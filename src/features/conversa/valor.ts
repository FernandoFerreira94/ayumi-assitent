import { plano } from "./tempo";

/** 8 ou mais números seguidos (com espaço, traço ou parênteses no meio): telefone ou documento. */
export const SEQUENCIA = /\+?\(?\d(?:[\s().-]*\d){7,}/g;

export function acharTelefone(t: string): string | undefined {
  const m = t.match(SEQUENCIA)?.[0].replace(/\D/g, "");
  return m && m.length >= 8 && m.length <= 13 ? m : undefined;
}

const NUM = "(\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)( mil)?";
const MARCADO = new RegExp(`(?:r\\$ ?${NUM})|(?:${NUM} ?(?:reais|real|conto|contos|pila)\\b)`);

/** Dinheiro em centavos. Hora, data e telefone não contam. */
export function acharValor(texto: string): number | undefined {
  const t = plano(texto)
    .replace(SEQUENCIA, " ")
    .replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, " ")
    .replace(/\bdia \d{1,2}\b/g, " ")
    .replace(/\b\d{1,2} ?(:|h) ?\d{2}\b/g, " ")
    .replace(/\b\d{1,2} ?(h|hs|hrs?|horas?)\b/g, " ")
    .replace(/\b(as|das|pras|pelas) \d{1,2}\b/g, " ")
    .replace(/\b\d{1,2} (da|de) (manha|tarde|noite)\b/g, " ");
  const m = MARCADO.exec(t) ?? new RegExp(`\\b${NUM}(?![\\d%])`).exec(t);
  if (!m) return undefined;
  const achou = m.slice(1).filter((x): x is string => x !== undefined);
  const cru = achou[0]!;
  const limpo = /^\d{1,3}(\.\d{3})+/.test(cru) || cru.includes(",") ? cru.replace(/\./g, "").replace(",", ".") : cru;
  const c = Math.round(Number(limpo) * (achou[1] ? 1000 : 1) * 100);
  return c > 0 && c <= 99_999_999 ? c : undefined;
}
