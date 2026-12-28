import { entriesOf } from "@/features/owner-notices/holidays";

export type DayOff = { date: string; name: string; scope: "nacional" | "estadual" | "municipal" };

/**
 * Os dias de feriado de fato entre `from` e `to` (inclusive), um por data. Na coincidência vale o nacional,
 * depois o do estado. Ponto facultativo (Carnaval, Corpus Christi) só entra onde a cidade ou o estado tem.
 */
export function daysOffBetween(from: string, to: string, uf?: string | null, city?: string | null): DayOff[] {
  const out = new Map<string, DayOff>();
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++)
    for (const h of entriesOf(y, uf, city))
      if (h.holiday && h.date >= from && h.date <= to && !out.has(h.date))
        out.set(h.date, { date: h.date, name: h.name, scope: h.scope as DayOff["scope"] });
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
}
