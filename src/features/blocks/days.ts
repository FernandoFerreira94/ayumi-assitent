// Bloqueio de dia inteiro é um registro comum em `blocks`, de 00:00 a 00:00: estas regras o reconhecem pelas horas.
import type { Span } from "@/features/appointments/timeline";
import { weekdayOf, type Day } from "@/features/hours/slots";
import { addDays, dayRange, todayStr } from "@/lib/dates";

export const MAX_BLOCK_DAYS = 90;
export type DayRange = { from: string; to: string; days: number }; // YYYY-MM-DD, inclusivo

const DAY_MS = 86_400_000;
const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** Contagem inclusiva: o mesmo dia vale 1. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
}

export function wholeDays(b: { startsAt: Date; endsAt: Date }): DayRange | null {
  const from = todayStr(b.startsAt);
  const after = todayStr(b.endsAt); // o fim é exclusivo: 00:00 do dia seguinte ao último
  const atMidnight = (d: Date, date: string) => d.getTime() === dayRange(date)[0].getTime();
  if (b.endsAt <= b.startsAt || !atMidnight(b.startsAt, from) || !atMidnight(b.endsAt, after)) return null;
  const to = addDays(after, -1);
  return { from, to, days: daysBetween(from, to) };
}

/** Parte do bloqueio que cai no dia mostrado, em minutos desde 00:00 (um período longo não estica a grade). */
export function clipToDay(b: { startsAt: Date; endsAt: Date }, date: string): Span {
  const midnight = dayRange(date)[0].getTime();
  const minutes = (d: Date) => Math.min(1440, Math.max(0, Math.round((d.getTime() - midnight) / 60_000)));
  return { start: minutes(b.startsAt), end: minutes(b.endsAt) };
}

export const daysLabel = (n: number) => (n === 1 ? "1 dia" : `${n} dias`);

/** Próximo dia em que o salão abre depois de `to`; sem expediente (ou tudo fechado), o dia seguinte. */
export function returnDay(to: string, week?: Day[]): string {
  const next = Array.from({ length: 7 }, (_, i) => addDays(to, i + 1));
  return next.find((d) => week?.[weekdayOf(d)]) ?? next[0];
}

const shortDay = (date: string) => `${WEEKDAYS[weekdayOf(date)]}, ${date.slice(8)}/${date.slice(5, 7)}`;

/** "De ter, 05/01 a qui, 14/01"; um dia só, "Ter, 05/01". */
export function periodText(from: string, to: string): string {
  const first = shortDay(from);
  return from === to ? first.charAt(0).toUpperCase() + first.slice(1) : `De ${first} a ${shortDay(to)}`;
}

export function rangeText(from: string, to: string, week?: Day[]): string {
  const period = periodText(from, to);
  const back = returnDay(to, week);
  const article = [0, 6].includes(weekdayOf(back)) ? "no" : "na"; // no domingo, no sábado
  return `${period}. Volta ${article} ${shortDay(back)}.`;
}
