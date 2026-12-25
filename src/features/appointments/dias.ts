import { addDays } from "@/lib/dates";
import { weekOf } from "./agenda-grid";

const firstOf = (date: string) => `${date.slice(0, 7)}-01`;

/** Semanas (domingo a sábado) que cobrem o mês de `date`. */
export function monthWeeks(date: string): string[][] {
  const weeks: string[][] = [];
  for (let d = firstOf(date); d.slice(0, 7) <= date.slice(0, 7); d = addDays(weeks[weeks.length - 1][6], 1)) weeks.push(weekOf(d));
  return weeks;
}

/** Dia escolhido pela seta: na semana, o mesmo dia da vizinha; no mês, o dia 1 do vizinho (ou hoje, se for o mês corrente). */
export function stepDay(date: string, dir: 1 | -1, view: "week" | "month", today: string): string {
  if (view === "week") return addDays(date, dir * 7);
  const first = firstOf(addDays(firstOf(date), dir > 0 ? 31 : -1));
  return first.slice(0, 7) === today.slice(0, 7) ? today : first;
}
