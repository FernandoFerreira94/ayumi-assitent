import { SEND_TIMEOUT_MS } from "./evolution";
import { officialPort, type OfficialRules } from "./official-port";
import { MessagingOfflineError, MessagingRejectedError, MessagingTransientError, type MessagingPort } from "./port";

type Config = {
  graphVersion: string;
  phoneNumberId: string;
  accessToken: string;
} & OfficialRules;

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

  return officialPort(
    {
      async post(payload) {
        const reply = await request("messages", JSON.stringify(payload));
        return { id: reply?.messages?.[0]?.id ?? null };
      },
      async uploadJpeg(base64) {
        const form = new FormData();
        form.set("messaging_product", "whatsapp");
        form.set("type", "image/jpeg");
        form.set("file", new Blob([Buffer.from(base64, "base64")], { type: "image/jpeg" }), "foto.jpg");
        const media = await request("media", form);
        if (!media?.id) throw new MessagingTransientError("media_without_id");
        return media.id;
      },
    },
    cfg,
  );
}
