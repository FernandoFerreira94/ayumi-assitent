import { createHmac, timingSafeEqual } from "node:crypto";
import type { DeliveryUpdate } from "./delivery";
import type { Delivery } from "./delivery-state";
import type { InboundText } from "./replies";

/**
 * Confere o `X-Hub-Signature-256` da Meta: HMAC-SHA256 dos bytes BRUTOS do corpo com o app secret, no formato `sha256=<hex>`.
 * Tem que rodar antes de qualquer JSON.parse ou consulta ao banco. Comparação em tempo constante.
 */
export function verifyMetaSignature(rawBody: string | Buffer, header: string | null, appSecret: string): boolean {
  if (!appSecret || !header || !header.startsWith("sha256=")) return false;
  const given = Buffer.from(header.slice(7), "hex");
  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  // Hex inválido ou de outro tamanho gera buffer menor: timingSafeEqual lançaria, então recusa antes
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Texto dos botões do modelo (e das respostas rápidas) para a mesma resposta numérica que o lembrete aceita. */
const BUTTON_DIGIT: Record<string, "1" | "2" | "3"> = { confirmar: "1", remarcar: "2", cancelar: "3" };
const buttonText = (title: string) => BUTTON_DIGIT[title.trim().toLowerCase()] ?? title.trim();

const STATUS: Record<string, Delivery> = { sent: "sent", delivered: "delivered", read: "read", failed: "failed" };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** A Gupshup manda o endereço do arquivo; `url` de outro host (a Meta também pode mandar) não troca o id. */
const gupshupUrl = (v: unknown) => {
  const url = str(v);
  return url?.startsWith("https://filemanager.gupshup.io/") ? url : null;
};

type Media = { id: string; url: string | null; mime: string; caption: string | null };
const media = (v: unknown): Media | null => {
  const o = obj(v);
  const id = str(o?.id);
  return id ? { id, url: gupshupUrl(o?.url), mime: (str(o?.mime_type) ?? "").split(";")[0].trim().toLowerCase(), caption: str(o?.caption) } : null;
};

/** Uma mensagem recebida da Meta no formato que o resto do sistema já entende; null = tipo que ignoramos. */
function toInbound(tenantId: string, m: Obj): InboundText | null {
  const externalId = str(m.id);
  // A Meta manda `from` só com dígitos (sem "+"): é o mesmo formato de `phoneDigits` da Evolution
  const phoneDigits = (str(m.from) ?? "").replace(/\D/g, "");
  if (!externalId || !phoneDigits) return null;
  const quotedId = str(obj(m.context)?.id);
  const base = { tenantId, externalId, fromMe: false, phoneDigits, ...(quotedId ? { quotedId } : {}) };
  const type = str(m.type);

  if (type === "text") {
    const body = str(obj(m.text)?.body)?.trim();
    return body ? { ...base, text: body } : null;
  }
  if (type === "button") {
    const t = str(obj(m.button)?.text);
    return t ? { ...base, text: buttonText(t) } : null;
  }
  if (type === "interactive") {
    const reply = obj(obj(m.interactive)?.button_reply) ?? obj(obj(m.interactive)?.list_reply);
    const t = str(reply?.title);
    return t ? { ...base, text: buttonText(t) } : null;
  }
  if (type === "image" || type === "document") {
    const f = media(m[type]);
    if (!f) return null;
    const kind = f.mime === "application/pdf" ? "pdf" : f.mime.startsWith("image/") ? "image" : null;
    // Outros arquivos (zip, planilha...) seguem ignorados, como na Evolution
    if (!kind) return null;
    const attachment = { kind, mime: kind === "pdf" ? "application/pdf" : f.mime, externalId: f.url ?? f.id } as const;
    const caption = f.caption?.trim();
    if (caption) return { ...base, text: caption, attachment };
    return { ...base, text: kind === "pdf" ? "[documento]" : "[foto]", media: true, attachment };
  }
  if (type === "audio") return media(m.audio) ? { ...base, text: "[áudio]", media: true } : null;
  if (type === "video") return media(m.video) ? { ...base, text: "[vídeo]", media: true } : null;
  if (type === "sticker") return media(m.sticker) ? { ...base, text: "[figurinha]", media: true } : null;
  // reaction, location, contacts, unsupported...: não viram conversa
  return null;
}

/**
 * Tira do corpo do webhook da Meta (`entry[].changes[].value`) as mensagens recebidas e os avisos de entrega, já com
 * o salão resolvido. `phone_number_id` sem salão (desconectado, conta apagada) é ignorado sem erro. Nunca lança por
 * formato inesperado.
 */
export async function parseMetaWebhook(
  body: unknown,
  tenantIdFor: (phoneNumberId: string) => Promise<string | null>,
): Promise<{ inbound: InboundText[]; deliveries: DeliveryUpdate[] }> {
  const inbound: InboundText[] = [];
  const deliveries: DeliveryUpdate[] = [];
  const cache = new Map<string, Promise<string | null>>();
  const resolve = (pn: string) => {
    let p = cache.get(pn);
    if (!p) cache.set(pn, (p = tenantIdFor(pn)));
    return p;
  };
  for (const entry of arr(obj(body)?.entry)) {
    for (const change of arr(obj(entry)?.changes)) {
      const c = obj(change);
      // Eco = o que a dona digitou no app do WhatsApp Business do mesmo número
      const isEcho = c?.field === "smb_message_echoes";
      if (c?.field !== undefined && c.field !== "messages" && !isEcho) continue;
      const value = obj(c?.value);
      const pn = str(obj(value?.metadata)?.phone_number_id);
      if (!value || !pn) continue;
      const tenantId = await resolve(pn);
      if (!tenantId) continue;
      for (const raw of arr(value.messages)) {
        const m = obj(raw);
        const parsed = m ? toInbound(tenantId, m) : null;
        if (parsed) inbound.push(parsed);
      }
      for (const raw of arr(value.message_echoes)) {
        const m = obj(raw);
        // No eco, quem identifica a conversa é o destinatário (`to`)
        const parsed = m ? toInbound(tenantId, { ...m, from: m.to }) : null;
        if (parsed) inbound.push({ ...parsed, fromMe: true });
      }
      for (const raw of arr(value.statuses)) {
        const s = obj(raw);
        // Gupshup: o envio foi gravado com o id dela (`gs_id`); a Meta só manda `id`
        const id = str(s?.gs_id) ?? str(s?.id);
        const delivery = STATUS[str(s?.status) ?? ""];
        if (id && delivery) deliveries.push({ tenantId, externalId: id, delivery });
      }
    }
  }
  return { inbound, deliveries };
}
