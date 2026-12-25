import { TEMPLATE_VARS, type Notice, type TemplateKey } from "./notice";
import { MessagingRejectedError, MessagingTransientError, type MessagingPort } from "./port";
import { TEMPLATES, templateName } from "./templates";

// Regra comum do WhatsApp oficial (janela de 24h e modelo): o provedor fornece só o transporte.

export type OfficialTransport = {
  /**
   * Corpo no formato da Cloud API; erros já traduzidos para as classes de port.ts. Janela fechada precisa sair como
   * `MessagingRejectedError` com a mensagem exatamente "131047": é por ela que o aviso é reenviado como modelo.
   */
  post(payload: Record<string, unknown>): Promise<{ id: string | null }>;
  uploadJpeg(base64: string): Promise<string>; // id da mídia
};

export type OfficialRules = {
  /** A cliente falou com o salão nas últimas 24h? Só então a Meta aceita texto livre. */
  windowOpen: (toE164: string) => Promise<boolean>;
  /** A Meta já aprovou este modelo para o salão, na categoria esperada? Fora da janela só sai assim. */
  templateReady: (kind: TemplateKey) => Promise<boolean>;
};

/** Código da Meta: passou de 24h desde a última mensagem da cliente (texto livre não é mais aceito). */
const WINDOW_CLOSED_CODE = 131047;
/** Limites de taxa da Meta: voltam a funcionar sozinhos, então vale tentar de novo. */
export const RATE_LIMIT_CODES: ReadonlySet<number> = new Set([4, 80007, 130429, 131056]);

export function officialPort(transport: OfficialTransport, rules: OfficialRules): MessagingPort {
  const post = (toE164: string, payload: Record<string, unknown>) =>
    transport.post({ messaging_product: "whatsapp", recipient_type: "individual", to: toE164.replace(/\D/g, ""), ...payload });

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
    if (!(await rules.templateReady(notice.kind))) throw new MessagingRejectedError("template_not_ready");
    const components: unknown[] = [{ type: "body", parameters }];
    // Autenticação: a Meta exige o mesmo código também no botão "Copiar código"
    if (TEMPLATES[notice.kind].category === "AUTHENTICATION")
      components.push({ type: "button", sub_type: "url", index: "0", parameters });
    return post(toE164, {
      type: "template",
      template: { name: templateName(notice.kind), language: { code: "pt_BR" }, components },
    });
  }

  /** A foto sobe antes da mensagem: se o upload falha, nada saiu e o salão não é cobrado. */
  async function uploadJpeg(base64: string) {
    try {
      return await transport.uploadJpeg(base64);
    } catch (e) {
      if (e instanceof MessagingTransientError) throw new MessagingTransientError(e.message, true);
      throw e;
    }
  }

  const sendFreeText = (toE164: string, text: string) => post(toE164, { type: "text", text: { body: text } });

  return {
    async sendText(toE164, text) {
      assertE164(toE164);
      if (!(await rules.windowOpen(toE164))) throw new MessagingRejectedError("window_closed");
      return sendFreeText(toE164, text);
    },
    async sendImage(toE164, base64, caption) {
      assertE164(toE164);
      // Foto é texto livre para a Meta: com a janela fechada nem sobe a mídia
      if (!(await rules.windowOpen(toE164))) throw new MessagingRejectedError("window_closed");
      const id = await uploadJpeg(base64);
      return post(toE164, { type: "image", image: { id, ...(caption ? { caption } : {}) } });
    },
    async sendNotice(toE164, notice) {
      assertE164(toE164);
      if (!(await rules.windowOpen(toE164))) return sendTemplate(toE164, notice);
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
