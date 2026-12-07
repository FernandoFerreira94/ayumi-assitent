// Regras puras do aniversário (sem banco): seguras para o bundle do navegador.
export type Birthday = { day: number; month: number };

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
// Fevereiro com 29: o dia 29/02 é válido como aniversário
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * Lê "dd/mm" (com ou sem zero à esquerda). Vazio = `undefined` (sem aniversário); data que não existe = `null`.
 * 29/02 é aceito.
 */
export function parseBirthday(raw: string): Birthday | null | undefined {
  const v = raw.trim();
  if (!v) return undefined;
  const m = v.match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/);
  if (!m) return null;
  return validBirthday(Number(m[1]), Number(m[2]));
}

/** Dia e mês numéricos (de vCard, Google, agenda do celular): devolve o aniversário ou `undefined` se não existir. */
export function toBirthday(day: unknown, month: unknown): Birthday | undefined {
  if (typeof day !== "number" || typeof month !== "number") return undefined;
  return validBirthday(day, month) ?? undefined;
}

function validBirthday(day: number, month: number): Birthday | null {
  if (!Number.isInteger(day) || !Number.isInteger(month) || month < 1 || month > 12) return null;
  if (day < 1 || day > DAYS_IN_MONTH[month - 1]) return null;
  return { day, month };
}

/**
 * O aniversário cai em `date` (YYYY-MM-DD)? Quem faz 29/02 comemora em 28/02 nos anos não bissextos
 * (e só no 29 nos bissextos).
 */
export function birthdayOn(b: Birthday, date: string): boolean {
  const [y, m, d] = date.split("-").map(Number);
  if (b.day === 29 && b.month === 2 && !isLeap(y)) return m === 2 && d === 28;
  return b.month === m && b.day === d;
}
