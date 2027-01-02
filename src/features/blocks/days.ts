// Bloqueio de dia inteiro é um registro comum em `blocks`, de 00:00 a 00:00: estas regras o reconhecem pelas horas.
import type { Traduz } from "@/i18n/entrada-pt";
import { ptPainel } from "@/i18n/painel-pt";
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

export const daysLabel = (n: number, t: Traduz = ptPainel) => (n === 1 ? t("dias.um") : t("dias.varios", { n }));

/** Próximo dia em que o salão abre depois de `to`; sem expediente (ou tudo fechado), o dia seguinte. */
export function returnDay(to: string, week?: Day[]): string {
  const next = Array.from({ length: 7 }, (_, i) => addDays(to, i + 1));
  return next.find((d) => week?.[weekdayOf(d)]) ?? next[0];
}

const shortDay = (date: string, locale = "pt-BR") => {
  const day =
    locale === "pt-BR"
      ? WEEKDAYS[weekdayOf(date)]
      : new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`)).replace(".", "");
  return `${day}, ${date.slice(8)}/${date.slice(5, 7)}`;
};

/** "De ter, 05/01 a qui, 14/01"; um dia só, "Ter, 05/01". */
export function periodText(from: string, to: string, t: Traduz = ptPainel, locale = "pt-BR"): string {
  const first = shortDay(from, locale);
  return from === to ? first.charAt(0).toUpperCase() + first.slice(1) : t("periodoDe", { de: first, ate: shortDay(to, locale) });
}

export function rangeText(from: string, to: string, week?: Day[], t: Traduz = ptPainel, locale = "pt-BR"): string {
  const period = periodText(from, to, t, locale);
  const back = returnDay(to, week);
  const key = [0, 6].includes(weekdayOf(back)) ? "voltaNo" : "voltaNa"; // no domingo, no sábado
  return `${period}. ${t(key, { dia: shortDay(back, locale) })}`;
}
