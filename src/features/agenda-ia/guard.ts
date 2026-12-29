// O texto livre do modelo passa por aqui antes de sair. Só o sistema afirma que algo foi marcado.
const MAX = 500;
const CLAIM =
  /\b(prontinho|marquei|agendei|remarquei|desmarquei|cancelei|confirmei|reservei)\b|\b(foi|est[áa]|ficou|deixei|seu hor[áa]rio(?!\s+marcado\s+é\s))\s+(\S+\s+)?(marcad|agendad|remarcad|desmarcad|cancelad|confirmad|reservad)/i;
const LINK = /https?:|www\.|[a-z0-9-]\.(?:com|br|net|org|app|io|me|ly)\b/i;
const PHONE = /(?:\d[\s().-]*){8}/;
const centsIn = (text: string) =>
  Array.from(text.matchAll(/R\$\s?(\d[\d.]*)(?:,(\d{2}))?/g), (m) => Number(m[1]!.replace(/\./g, "")) * 100 + Number(m[2] ?? 0));

// "Só um instante, vou verificar": não há próxima rodada, a pessoa ficaria esperando
const PROMISE = /\b(vou|já|ja)\s+(só\s+)?(verificar|conferir|checar|consultar|ver|olhar|te\s+(falo|aviso|retorno))\b|\b(só\s+)?um\s+(instante|momento|minutinho|segundo)\b/i;
export const promisesToCheck = (text: string) => PROMISE.test(text);

/** null = não enviar. */
export function guardReply(text: string, allowedCents: ReadonlySet<number>): string | null {
  const t = text.trim();
  if (!t || t.length > MAX || CLAIM.test(t) || LINK.test(t) || PHONE.test(t)) return null;
  // "R$" escrito de outro jeito (45 reais) também precisa estar no catálogo
  const reais = Array.from(t.matchAll(/(\d+)(?:,(\d{2}))?\s*reais/gi), (m) => Number(m[1]) * 100 + Number(m[2] ?? 0));
  return [...centsIn(t), ...reais].every((c) => allowedCents.has(c)) ? t : null;
}
