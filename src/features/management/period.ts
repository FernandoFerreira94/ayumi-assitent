// Período da Gestão pela query `?p=`: "atual" (mês corrente), "anterior" ou "AAAA-MM-DD_AAAA-MM-DD" (fim inclusive).
import { monthRange, shiftMonth } from "@/features/finance/period";
import { periodLabel, type Period } from "@/features/payroll/period";
import { addDays, dayRange, isDateStr, todayStr } from "@/lib/dates";

export type PeriodKey = "atual" | "anterior" | "custom";

/** Períodos de fechamento da equipe (dona com a comissão ligada): o em aberto e o último fechado. */
export type PayrollPeriods = {
  open: Period;
  last: Period | null;
  /** O fechamento antes de `last` (só Meus números usa: é com ele que "Anterior" se compara) */
  beforeLast?: Period | null;
};

export type ResolvedPeriod = { key: PeriodKey; range: [Date, Date]; label: string };

/** "Dezembro de 2026" → "dezembro": o rótulo entra no meio da frase ("A pagar à equipe em dezembro"). */
const monthLabel = (ym: string) => monthRange(ym).label.split(" ")[0]!.toLocaleLowerCase("pt-BR");

/** "2026-12-24" → "24/12". */
export const ddmm = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** "2025-11-24" → "24/11/2025". */
const ddmmyyyy = (date: string) => `${ddmm(date)}/${date.slice(0, 4)}`;

/**
 * Rótulo de um intervalo (fim inclusive): "03/11 a 20/11", ou "03/11" num dia só. Se alguma ponta cai fora do ano
 * de `today`, as duas levam o ano ("20/12/2026 a 05/01/2027"), para não confundir com o mesmo dia deste ano.
 */
export function rangeLabel(from: string, to: string, today: string): string {
  const year = today.slice(0, 4);
  const fmt = from.startsWith(year) && to.startsWith(year) ? ddmm : ddmmyyyy;
  return from === to ? fmt(from) : `${fmt(from)} a ${fmt(to)}`;
}

/** Teto do intervalo escolhido (dias, contando os dois extremos): um ano, para `?p=` não varrer o histórico todo. */
const MAX_CUSTOM_DAYS = 366;

/** Valor de `?p=` para um intervalo escolhido (datas YYYY-MM-DD, fim inclusive). */
export const customParam = (from: string, to: string) => `${from}_${to}`;

/** `?p=` do período carregado (o inverso de `resolvePeriod`); `to` é o fim exclusivo, como em `view.period`. */
export const periodParam = (key: PeriodKey, from: string, to: string) =>
  key === "custom" ? customParam(from, addDays(to, -1)) : key;

/**
 * Lê `?p=`. Com `payroll` (dona, comissão ligada) "atual" é o período de fechamento em aberto e "anterior" o último
 * fechado; sem fechamento anterior, "anterior" segue o mês passado. Qualquer coisa inválida (datas invertidas, formato errado, mais de 366 dias) volta para o mês atual. */
export function resolvePeriod(p: string | undefined, today: string, payroll?: PayrollPeriods | null): ResolvedPeriod {
  const ym = today.slice(0, 7);
  const ofPeriod = (key: "atual" | "anterior", per: Period): ResolvedPeriod => ({
    key,
    range: [dayRange(per.start)[0], dayRange(per.end)[1]],
    label: periodLabel(per, today),
  });
  if (p === "anterior" && payroll?.last) return ofPeriod("anterior", payroll.last);
  if (p === "anterior") {
    const prev = shiftMonth(ym, -1);
    return { key: "anterior", range: monthRange(prev).range, label: monthLabel(prev) };
  }
  const [from, to, extra] = (p ?? "").split("_");
  if (
    from &&
    to &&
    extra === undefined &&
    isDateStr(from) &&
    isDateStr(to) &&
    from <= to &&
    to <= addDays(from, MAX_CUSTOM_DAYS - 1)
  ) {
    return {
      key: "custom",
      range: [dayRange(from)[0], dayRange(to)[1]],
      label: rangeLabel(from, to, today),
    };
  }
  if (payroll) return ofPeriod("atual", payroll.open);
  return { key: "atual", range: monthRange(ym).range, label: monthLabel(ym) };
}

/**
 * Período de comparação (a variação de Meus números): o mês anterior ao mês carregado; para datas escolhidas, o
 * mesmo tanto de dias logo antes. Com `payroll` (profissional, comissão ligada) "atual" compara com o último fechado
 * e "anterior" com o fechamento antes dele; sem esse fechamento, o mesmo tanto de dias logo antes.
 */
export function previousPeriod(
  { key, range: [from, to] }: ResolvedPeriod,
  payroll?: PayrollPeriods | null,
  today = todayStr(),
): { range: [Date, Date]; label: string } {
  const sameLengthBefore = { range: [new Date(2 * from.getTime() - to.getTime()), from] as [Date, Date], label: "o período anterior" };
  if (key === "custom") return sameLengthBefore;
  if (payroll && (key === "atual" || payroll.last)) {
    const prior = key === "atual" ? payroll.last : (payroll.beforeLast ?? null);
    if (!prior) return sameLengthBefore;
    return { range: [dayRange(prior.start)[0], dayRange(prior.end)[1]], label: periodLabel(prior, today) };
  }
  const prev = shiftMonth(todayStr(from).slice(0, 7), -1);
  return { range: monthRange(prev).range, label: monthLabel(prev) };
}

/** "em dezembro" para mês e "em 1 a 15 dez" para fechamento; "de 03/11 a 20/11" para datas escolhidas (dd/mm). */
export const periodPhrase = (label: string) => (/^\d{2}\//.test(label) ? `de ${label}` : `em ${label}`);
