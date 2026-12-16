import { toE164 } from "@/lib/phone";

/** Vale enquanto o dono não salvar outro em /admin/suporte (e se o banco falhar). */
export const DEFAULT_SUPPORT_PHONE = "+5512992184940";

/** DDD sem zero; celular começa com 9, fixo (WhatsApp Business) de 2 a 5. */
const BR_WHATSAPP = /^\+55[1-9]{2}(9\d{8}|[2-5]\d{7})$/;

export function parseSupportPhone(raw: string): string | null {
  const e164 = toE164(raw);
  return e164 && BR_WHATSAPP.test(e164) ? e164 : null;
}

export function supportWhatsappUrl(e164: string, text: string): string {
  return `https://wa.me/${e164.slice(1)}?text=${encodeURIComponent(text)}`;
}
