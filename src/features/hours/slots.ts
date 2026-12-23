import { toInstant } from "@/lib/dates";

export type Day = { opens: string; closes: string; breakStart?: string | null; breakEnd?: string | null } | null;
export type Busy = { startsAt: Date; endsAt: Date };

/** Expediente padrão enquanto o estúdio não configurar: seg–sáb, 09:00–18:00. */
export const DEFAULT_HOURS: Day[] = [null, ...Array.from({ length: 6 }, () => ({ opens: "09:00", closes: "18:00" }))];

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const toHHmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Pausa do dia como intervalo ocupado, ou null quando não há. */
export function dayBreak(date: string, day: Day): Busy | null {
  if (!day?.breakStart || !day.breakEnd) return null;
  return { startsAt: toInstant(date, day.breakStart), endsAt: toInstant(date, day.breakEnd) };
}

/** Dia da semana (0 = domingo) de uma data YYYY-MM-DD, independente do fuso do servidor. */
export const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/**
 * O atendimento de `durationMin` começando em `time` cabe no expediente sem cruzar pausa nem ocupado?
 * Aceita início fora da grade (08:15): quem troca o serviço mantém o horário que já tem.
 */
export function fitsAt(a: { date: string; day: Day; time: string; durationMin: number; busy: Busy[] }): boolean {
  const { date, day, time, durationMin } = a;
  if (!day) return false;
  const from = toMin(time);
  if (from < toMin(day.opens) || from + durationMin > toMin(day.closes)) return false;
  const start = toInstant(date, time);
  const end = new Date(start.getTime() + durationMin * 60_000);
  // A pausa do dia conta como horário ocupado
  const pause = dayBreak(date, day);
  return !(pause ? [...a.busy, pause] : a.busy).some((b) => start < b.endsAt && end > b.startsAt);
}

/**
 * Horários de início livres para um serviço de `durationMin` minutos.
 * Grade de `stepMin`; o atendimento inteiro precisa caber no expediente e não pode cruzar ocupados.
 * `notBefore` esconde horários que já passaram (hoje).
 */
export function freeSlots(args: {
  date: string;
  day: Day;
  durationMin: number;
  busy: Busy[];
  stepMin?: number;
  notBefore?: Date;
}): string[] {
  const { date, day, durationMin, busy, stepMin = 30, notBefore } = args;
  if (!day) return [];
  const out: string[] = [];
  for (let m = toMin(day.opens); m + durationMin <= toMin(day.closes); m += stepMin) {
    const time = toHHmm(m);
    if (notBefore && toInstant(date, time) < notBefore) continue;
    if (fitsAt({ date, day, time, durationMin, busy })) out.push(time);
  }
  return out;
}
