import { phoneKey } from "@/features/suporte-ia/identify";

/**
 * O WhatsApp entrega o telefone com o país, às vezes sem o nono dígito. Só vale 55 + DDD + número: sem isso, um
 * número de outro país com o mesmo final passaria pelo dono.
 */
export function sameOwnerPhone(phoneDigits: string, savedE164: string): boolean {
  return /^55\d{10,11}$/.test(phoneDigits) && phoneKey(phoneDigits) === phoneKey(savedE164);
}
