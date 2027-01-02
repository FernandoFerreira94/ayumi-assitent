// Brasil não tem horário de verão desde 2019: o estúdio usa UTC-3 fixo (America/Sao_Paulo).
import type { Locale } from "@/i18n/locales";
import { firstName } from "@/lib/names";

const OFFSET = "-03:00";
const TZ = "America/Sao_Paulo";

/** O idioma muda só a escrita: fuso e moeda são os do Brasil nos três. */
const INTL: Record<Locale, string> = { "pt-BR": "pt-BR", en: "en-US", es: "es" };
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const noon = (date: string) => new Date(`${date}T12:00:00${OFFSET}`);

export const isDateStr = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00${OFFSET}`));

/** Formatador YYYY-MM-DD no fuso do estúdio, criado uma vez: montar um `Intl.DateTimeFormat` por chamada pesa em laços longos. */
const DATE_FMT = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });

/** Data de hoje (YYYY-MM-DD) no fuso do estúdio. */
export function todayStr(now = new Date()): string {
  return DATE_FMT.format(now);
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00${OFFSET}`);
  d.setUTCDate(d.getUTCDate() + n);
  return DATE_FMT.format(d);
}

/** Início (inclusivo) e fim (exclusivo) do dia no fuso do estúdio. */
export function dayRange(date: string): [Date, Date] {
  return [new Date(`${date}T00:00:00${OFFSET}`), new Date(`${addDays(date, 1)}T00:00:00${OFFSET}`)];
}

/** Combina data e hora locais (YYYY-MM-DD + HH:mm) em um instante. */
export const toInstant = (date: string, time: string) => new Date(`${date}T${time}:00${OFFSET}`);

export const formatTime = (d: Date, locale: Locale = "pt-BR") =>
  new Intl.DateTimeFormat(INTL[locale], { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

export const formatDayTitle = (date: string, locale: Locale = "pt-BR") =>
  new Intl.DateTimeFormat(INTL[locale], { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(
    noon(date),
  );

/** "Novembro de 2026": o mês do dia escolhido, já que a faixa de dias só mostra o número. */
export const formatMonthYear = (date: string, locale: Locale = "pt-BR") =>
  capitalize(new Intl.DateTimeFormat(INTL[locale], { timeZone: TZ, month: "long", year: "numeric" }).format(noon(date)));

/** Saudação pelo horário do estúdio, com o primeiro nome quando houver. */
export function greeting(now: Date, name?: string | null): string {
  const hour =
    Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hour12: false }).format(now)) % 24;
  const base = hour >= 5 && hour < 12 ? "Bom dia" : hour >= 12 && hour < 18 ? "Boa tarde" : "Boa noite";
  const first = firstName(name);
  return first ? `${base}, ${first}` : base;
}

export const formatBRL = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

/** "dom., 8 de nov.": dia curto para os cartões da agenda. */
export const formatShortDate = (date: string, locale: Locale = "pt-BR") =>
  new Intl.DateTimeFormat(INTL[locale], { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(
    noon(date),
  );

/** "Domingo – 8 de nov. de 2026": título da visão de dia, como no Calendário do iPhone. */
export function formatCalendarTitle(date: string, locale: Locale = "pt-BR"): string {
  const d = noon(date);
  const wd = new Intl.DateTimeFormat(INTL[locale], { timeZone: TZ, weekday: "long" }).format(d);
  const rest = new Intl.DateTimeFormat(INTL[locale], { timeZone: TZ, day: "numeric", month: "short", year: "numeric" }).format(d);
  return `${capitalize(wd)} – ${rest}`;
}

const WEEKDAY_FMT = new Map<Locale, Intl.DateTimeFormat>();
const RELATIVE: Record<Locale, { today: string; tomorrow: string; yesterday: string }> = {
  "pt-BR": { today: "Hoje", tomorrow: "Amanhã", yesterday: "Ontem" },
  en: { today: "Today", tomorrow: "Tomorrow", yesterday: "Yesterday" },
  es: { today: "Hoy", tomorrow: "Mañana", yesterday: "Ayer" },
};

/** "Hoje", "Amanhã", "Ontem" ou o dia da semana curto ("Seg"), pelo calendário do estúdio. */
export function relativeDayLabel(d: Date, now = new Date(), locale: Locale = "pt-BR"): string {
  const day = todayStr(d);
  const today = todayStr(now);
  if (day === today) return RELATIVE[locale].today;
  if (day === addDays(today, 1)) return RELATIVE[locale].tomorrow;
  if (day === addDays(today, -1)) return RELATIVE[locale].yesterday;
  let fmt = WEEKDAY_FMT.get(locale);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(INTL[locale], { timeZone: TZ, weekday: "short" });
    WEEKDAY_FMT.set(locale, fmt);
  }
  return capitalize(fmt.format(d).replace(".", ""));
}

export const formatDayMonth = (d: Date, locale: Locale = "pt-BR") =>
  new Intl.DateTimeFormat(INTL[locale], { timeZone: TZ, day: "2-digit", month: "2-digit" }).format(d);
