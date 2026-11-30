/**
 * Duração do atendimento ajustada no "Tudo certo?" (prancha D1): − e + de 15 em 15 min, de 15 min a 8h.
 * Começa na soma das durações do catálogo; só muda o término (o valor do serviço não muda).
 */
export const DURATION_STEP = 15;
export const DURATION_MIN = 15;
export const DURATION_MAX = 480;

/** Um passo para menos ou para mais, sem sair da faixa. */
export function stepDuration(min: number, dir: -1 | 1) {
  return Math.min(DURATION_MAX, Math.max(DURATION_MIN, min + dir * DURATION_STEP));
}

/** Duração válida para gravar: múltiplo de 15 entre 15 min e 8h. */
export const isDuration = (min: number) =>
  Number.isInteger(min) && min >= DURATION_MIN && min <= DURATION_MAX && min % DURATION_STEP === 0;

/**
 * Lê o campo "durationMin" do formulário. Vazio = usa a do catálogo (null); fora da regra = "invalid".
 */
export function parseDurationField(raw: unknown): number | null | "invalid" {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  if (!/^\d{1,3}$/.test(text)) return "invalid";
  const n = Number(text);
  return isDuration(n) ? n : "invalid";
}

/** "14:00" + 90 min = "15:30" (passa da meia-noite volta para 00:00). */
export function endTime(time: string, min: number) {
  const total = (Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) + min) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export type BusyItem = { startsAt: Date; endsAt: Date; label: string };

/**
 * Primeiro horário ocupado que o atendimento atravessa: mesma regra do servidor (o intervalo do fim conta, e
 * terminar exatamente quando o próximo começa não é conflito). null = cabe.
 */
export function firstConflict(startsAt: Date, blockedUntil: Date, busy: BusyItem[]): BusyItem | null {
  const hits = busy
    .filter((b) => startsAt < b.endsAt && blockedUntil > b.startsAt)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  return hits[0] ?? null;
}
