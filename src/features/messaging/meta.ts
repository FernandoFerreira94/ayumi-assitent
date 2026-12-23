import { SEND_TIMEOUT_MS } from "./evolution";
import { TEMPLATE_VARS, type Notice, type TemplateKey } from "./notice";
import { MessagingOfflineError, MessagingRejectedError, MessagingTransientError, type MessagingPort } from "./port";
import { templateName } from "./templates";

type Config = {
  graphVersion: string;
  phoneNumberId: string;
  accessToken: string;
  /** A cliente falou com o salão nas últimas 24h? Só então a Meta aceita texto livre. */
  windowOpen: (toE164: string) => Promise<boolean>;
  /** A Meta já aprovou este modelo para o salão, na categoria esperada? Fora da janela só sai assim. */
  templateReady: (kind: TemplateKey) => Promise<boolean>;
};

/** Código da Meta: passou de 24h desde a última mensagem da cliente (texto livre não é mais aceito). */
const WINDOW_CLOSED_CODE = 131047;
/** Código da Meta: token de acesso inválido ou expirado. */
const TOKEN_EXPIRED_CODE = 190;
/** Limites de taxa da Meta: voltam a funcionar sozinhos, então vale tentar de novo. */
const RATE_LIMIT_CODES = new Set([4, 80007, 130429, 131056]);

/** WhatsApp Cloud API (Meta). `fetch` injetável para teste. */
export function metaMessaging(cfg: Config, fetchImpl: typeof fetch = fetch): MessagingPort {
  type Reply = {
    error?: { code?: number; message?: string; error_data?: { details?: string } };
    messages?: { id?: string }[];
    id?: string;
  };

  /** POST no número do salão com os erros traduzidos para a porta. O motivo do `Rejected` é o código da Meta (ou o status). */
  async function request(path: "messages" | "media", body: string | FormData): Promise<Reply | null> {
    let res: Response;
    try {
      res = await fetchImpl(`https://graph.facebook.com/${cfg.graphVersion}/${encodeURIComponent(cfg.phoneNumberId)}/${path}`, {
        method: "POST",
        // No multipart o próprio fetch põe o Content-Type com o boundary
        headers: { ...(typeof body === "string" ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${cfg.accessToken}` },
        body,
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
    } catch (e) {
      // Timeout: pode ter saído mesmo assim; volta para a fila como falha temporária (o webhook registra)
      throw new MessagingTransientError((e as Error)?.name === "TimeoutError" ? "timeout" : "network");
    }
    let reply: Reply | null = null;
    try {
      reply = await res.json();
    } catch {}
    if (res.ok) return reply;
    const code = reply?.error?.code;
    if (res.status === 401 || res.status === 403 || code === TOKEN_EXPIRED_CODE) throw new MessagingOfflineError(String(code ?? res.status));
    // Limite de taxa é recusado antes de sair; no 5xx não dá para saber
    const rateLimited = res.status === 429 || (code !== undefined && RATE_LIMIT_CODES.has(code));
    if (rateLimited || res.status >= 500) throw new MessagingTransientError(String(code ?? res.status), rateLimited);
    // Demais 4xx (131026, 131047, 400 de número...): repetir o mesmo pedido não muda nada
    // Sem código (ou 100, parâmetro inválido) o status sozinho não diz o motivo: junta um trecho da explicação da Meta
    // (nunca contém o token: a Meta não o ecoa e ele só vai no cabeçalho).
    const detail = reply?.error?.error_data?.details ?? reply?.error?.message;
    const reason = String(code ?? res.status);
    throw new MessagingRejectedError(detail && (code === undefined || code === 100) ? `${reason}: ${detail.slice(0, 120)}` : reason);
  }

  async function post(toE164: string, payload: Record<string, unknown>): Promise<{ id: string | null }> {
    const reply = await request(
      "messages",
      JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: toE164.replace(/\D/g, ""), ...payload }),
    );
    return { id: reply?.messages?.[0]?.id ?? null };
  }

  const assertE164 = (toE164: string) => {
    // Só número E.164 de verdade (cliente anonimizada guarda "anon:<id>", cujos dígitos não são telefone)
    if (!/^\+\d+$/.test(toE164)) throw new MessagingRejectedError("not_e164");
  };

  async function sendTemplate(toE164: string, notice: Notice) {
    // A Meta recusa quebra de linha, tabulação e espaços seguidos dentro de variável
    const parameters = TEMPLATE_VARS[notice.kind].map((k) => ({
      type: "text",
      text: (notice.vars[k] ?? "").replace(/\s+/g, " ").trim(),
    }));
    // A Meta recusa parâmetro vazio: nem chama a API (ex.: cobrança sem link do Mercado Pago nem chave Pix)
    if (parameters.some((p) => p.text === "")) throw new MessagingRejectedError("empty_param");
    if (!(await cfg.templateReady(notice.kind))) throw new MessagingRejectedError("template_not_ready");
    return post(toE164, {
      type: "template",
      template: { name: templateName(notice.kind), language: { code: "pt_BR" }, components: [{ type: "body", parameters }] },
    });
  }

  const sendFreeText = (toE164: string, text: string) => post(toE164, { type: "text", text: { body: text } });

  return {
    async sendText(toE164, text) {
      assertE164(toE164);
      if (!(await cfg.windowOpen(toE164))) throw new MessagingRejectedError("window_closed");
      return sendFreeText(toE164, text);
    },
    async sendImage(toE164, base64, caption) {
      assertE164(toE164);
      // Foto é texto livre para a Meta: com a janela fechada nem sobe a mídia
      if (!(await cfg.windowOpen(toE164))) throw new MessagingRejectedError("window_closed");
      const form = new FormData();
      form.set("messaging_product", "whatsapp");
      form.set("type", "image/jpeg");
      form.set("file", new Blob([Buffer.from(base64, "base64")], { type: "image/jpeg" }), "foto.jpg");
      const media = await request("media", form);
      if (!media?.id) throw new MessagingTransientError("media_without_id");
      return post(toE164, { type: "image", image: { id: media.id, ...(caption ? { caption } : {}) } });
    },
    async sendNotice(toE164, notice) {
      assertE164(toE164);
      if (!(await cfg.windowOpen(toE164))) return sendTemplate(toE164, notice);
      try {
        return await sendFreeText(toE164, notice.text);
      } catch (e) {
        // Janela fechou entre a consulta e o envio: uma única nova tentativa, agora como modelo
        if (e instanceof MessagingRejectedError && e.message === String(WINDOW_CLOSED_CODE)) return sendTemplate(toE164, notice);
        throw e;
      }
    },
  };
}
