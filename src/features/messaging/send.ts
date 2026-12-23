import { fail, ok, type ActionResult } from "@/lib/errors";
import type { Notice } from "./notice";
import { MessagingOfflineError, MessagingQuotaError, MessagingRejectedError, type MessagingPort } from "./port";

/** Texto que a dona digita para uma cliente; limite folgado para não virar disparo de textão. */
export const MAX_MESSAGE = 1000;

/** Traduz a falha da porta para o erro que a tela mostra. */
async function translate(send: () => Promise<{ id: string | null }>): Promise<ActionResult<{ id: string | null }>> {
  try {
    return ok(await send());
  } catch (e) {
    // Desconectado pede reconectar; número recusado pede conferir o telefone; o resto (rede, 5xx) vale tentar de novo
    return failureOf(e);
  }
}

/** Código de tela de um envio barrado pelo saldo de mensagens. */
export const quotaCode = (e: MessagingQuotaError) => (e.reason === "paused" ? "MESSAGES_PAUSED" : "MESSAGES_EXHAUSTED");

/** Motivos de recusa da Meta que não são culpa do número: sem janela de 24h ou modelo ainda não aprovado. */
const REJECTION_CODES = { window_closed: "WINDOW_CLOSED", "131047": "WINDOW_CLOSED", template_not_ready: "TEMPLATE_NOT_READY" } as const;

function failureOf(e: unknown) {
  // Antes do "offline", que é a classe mãe: falta de saldo não se resolve reconectando
  if (e instanceof MessagingQuotaError) return fail(quotaCode(e));
  if (e instanceof MessagingOfflineError) return fail("WHATSAPP_OFFLINE");
  if (e instanceof MessagingRejectedError)
    return fail(REJECTION_CODES[e.message as keyof typeof REJECTION_CODES] ?? "WHATSAPP_INVALID_NUMBER");
  return fail("WHATSAPP_UNAVAILABLE");
}

/** Envia uma mensagem avulsa e traduz a falha da porta para o erro que a tela mostra. */
export async function sendDirect(
  port: MessagingPort | null,
  phoneE164: string,
  text: string,
): Promise<ActionResult<{ id: string | null }>> {
  if (!port) return fail("WHATSAPP_OFFLINE");
  return translate(() => port.sendText(phoneE164, text));
}

/** Como `sendDirect`, para aviso iniciado pelo salão (na Meta pode sair como modelo aprovado). */
export async function sendNoticeDirect(
  port: MessagingPort | null,
  phoneE164: string,
  notice: Notice,
): Promise<ActionResult<{ id: string | null }>> {
  if (!port) return fail("WHATSAPP_OFFLINE");
  return translate(() => port.sendNotice(phoneE164, notice));
}

/** Foto que a dona manda: o navegador já reduziu para JPEG; acima disso o servidor recusa (não confia no cliente). */
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

/** Só JPEG de verdade (assinatura FF D8 FF), nunca o tipo declarado pelo navegador. */
export const isJpeg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/** Texto gravado no histórico no lugar da imagem (o arquivo não fica guardado). */
export const photoBody = (caption: string) => (caption ? `📷 Foto
${caption}` : "📷 Foto");

/** Envia uma foto avulsa e traduz a falha da porta, como o texto. */
export async function sendDirectImage(
  port: MessagingPort | null,
  phoneE164: string,
  jpeg: Uint8Array,
  caption: string,
): Promise<ActionResult<{ id: string | null }>> {
  if (!port?.sendImage) return fail("WHATSAPP_OFFLINE");
  try {
    return ok(await port.sendImage(phoneE164, Buffer.from(jpeg).toString("base64"), caption));
  } catch (e) {
    return failureOf(e);
  }
}
