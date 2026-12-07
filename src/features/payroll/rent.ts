// Aluguel de espaço cobrado por fechamento: cada mês/semana é cobrado uma vez, no período em que ele termina.
import { addDays } from "@/lib/dates";
import { monthEnd, weekdayMon0, type Period } from "./period";
import type { Terms } from "@/features/team/terms";

/**
 * `workedDays` (YYYY-MM-DD, pode repetir): mensal precisa do mês inteiro e semanal da semana inteira, mesmo fora de
 * `p`; diário conta só os dias distintos dentro de `p`.
 */
export function rentForClosing(terms: Terms, p: Period, workedDays: string[]): number {
  if (terms.bond !== "rent" || !terms.rentCents || !terms.rentPeriod) return 0;
  const worked = new Set(workedDays);
  const inP = (d: string) => d >= p.start && d <= p.end;

  if (terms.rentPeriod === "day") return terms.rentCents * [...worked].filter(inP).length;

  let charges = 0;
  if (terms.rentPeriod === "month") {
    for (let cursor = p.start; cursor.slice(0, 7) <= p.end.slice(0, 7); cursor = addDays(monthEnd(cursor), 1)) {
      if (!inP(monthEnd(cursor))) continue;
      const ym = cursor.slice(0, 7);
      if ([...worked].some((d) => d.startsWith(ym))) charges++;
    }
  } else {
    for (let sunday = addDays(p.start, 6 - weekdayMon0(p.start)); sunday <= p.end; sunday = addDays(sunday, 7)) {
      const monday = addDays(sunday, -6);
      if ([...worked].some((d) => d >= monday && d <= sunday)) charges++;
    }
  }
  return terms.rentCents * charges;
}
