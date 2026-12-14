// Períodos de fechamento da equipe. Datas YYYY-MM-DD, fim inclusivo; só aritmética de calendário (sem Date local).
import { addDays } from "@/lib/dates";

export const PAYROLL_PERIODS = ["weekly", "biweekly", "semimonthly", "monthly"] as const;
export type PayrollPeriodKind = "weekly" | "biweekly" | "semimonthly" | "monthly";
export type Period = { start: string; end: string };

const DAY_MS = 86_400_000;
const utc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));

/** Dias inteiros de `a` até `b` (negativo se b é anterior). */
const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY_MS);

/** Segunda = 0 ... domingo = 6. */
export const weekdayMon0 = (d: string) => (new Date(utc(d)).getUTCDay() + 6) % 7;

/** Último dia do mês de `d`. */
export const monthEnd = (d: string) => {
  const y = +d.slice(0, 4);
  const m = +d.slice(5, 7);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

export function periodContaining(date: string, kind: PayrollPeriodKind, anchor: string | null): Period {
  const monday = addDays(date, -weekdayMon0(date));
  if (kind === "weekly") return { start: monday, end: addDays(monday, 6) };
  if (kind === "biweekly") {
    const base = anchor ?? monday;
    const start = addDays(base, Math.floor(daysBetween(base, date) / 14) * 14);
    return { start, end: addDays(start, 13) };
  }
  const ym = date.slice(0, 7);
  if (kind === "semimonthly") {
    return +date.slice(8, 10) <= 15
      ? { start: `${ym}-01`, end: `${ym}-15` }
      : { start: `${ym}-16`, end: monthEnd(date) };
  }
  return { start: `${ym}-01`, end: monthEnd(date) };
}

/** Sem fechamento anterior não se volta mais que isto: o histórico antigo pode já ter sido pago por fora. */
const FIRST_PERIOD_LOOKBACK_DAYS = 62;

/**
 * Próximo período a fechar. Sem fechamento anterior, é o da primeira atividade (`firstActivity`; sem ela, o de hoje).
 * Depois de uma troca de regra o primeiro pode ser mais curto, mas começa sempre no dia
 * seguinte ao último fechado: sem buraco e sem sobreposição.
 */
export function nextOpenPeriod(
  lastClosedEnd: string | null,
  today: string,
  kind: PayrollPeriodKind,
  anchor: string | null,
  firstActivity: string | null,
): Period {
  if (!lastClosedEnd) {
    const floor = addDays(today, -FIRST_PERIOD_LOOKBACK_DAYS);
    const first = firstActivity && firstActivity < today ? firstActivity : today;
    return periodContaining(first > floor ? first : floor, kind, anchor);
  }
  const start = addDays(lastClosedEnd, 1);
  return { start, end: periodContaining(start, kind, anchor).end };
}

/** A barra "Fechar" aparece quando o período já acabou; antes disso só com `early: true` na ação. */
export const isClosable = (p: Period, today: string) => today > p.end;

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const day = (d: string) => String(+d.slice(8, 10));
const mon = (d: string) => MONTHS[+d.slice(5, 7) - 1]!;

/** "31 dez"; com o ano quando não é o de `today`. */
export const dayLabel = (d: string, today: string) =>
  `${day(d)} ${mon(d)}${d.startsWith(today.slice(0, 4)) ? "" : ` ${d.slice(0, 4)}`}`;

/** "1 a 15 dez", "24 nov a 7 dez"; com o ano ("16 a 31 dez 2025") quando o período sai do ano de `today`. */
export function periodLabel(p: Period, today: string): string {
  const year = today.slice(0, 4);
  const sameYear = p.start.startsWith(year) && p.end.startsWith(year);
  const suffix = sameYear ? "" : ` ${p.end.slice(0, 4)}`;
  if (p.start === p.end) return `${day(p.start)} ${mon(p.start)}${suffix}`;
  if (p.start.slice(0, 7) === p.end.slice(0, 7)) return `${day(p.start)} a ${day(p.end)} ${mon(p.end)}${suffix}`;
  const startYear = p.start.slice(0, 4) !== p.end.slice(0, 4) ? ` ${p.start.slice(0, 4)}` : "";
  return `${day(p.start)} ${mon(p.start)}${startYear} a ${day(p.end)} ${mon(p.end)}${suffix}`;
}
