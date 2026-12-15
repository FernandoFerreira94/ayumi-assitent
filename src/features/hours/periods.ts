import type { Day } from "./slots";

export type Period = "Manhã" | "Tarde" | "Noite";

/** Manhã antes das 12h, tarde antes das 18h, noite o resto. Período sem horário fica de fora. */
export function groupByPeriod(times: string[]): { period: Period; times: string[] }[] {
  const of = (t: string): Period => (t < "12:00" ? "Manhã" : t < "18:00" ? "Tarde" : "Noite");
  return (["Manhã", "Tarde", "Noite"] as const)
    .map((period) => ({ period, times: times.filter((t) => of(t) === period) }))
    .filter((g) => g.times.length > 0);
}

const NAMES = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
/** "09:00" → "9h"; "09:30" → "9h30". */
const hour = (t: string) => `${Number(t.slice(0, 2))}h${t.slice(3) === "00" ? "" : t.slice(3)}`;

/** Expediente da semana (0 = domingo) em uma linha: "Ter a Sáb, 9h às 18h · pausa 12h". */
export function weekSummary(week: Day[]): string {
  const open = week.flatMap((d, i) => (d ? [{ i, ...d }] : []));
  if (open.length === 0) return "sem expediente";
  const [first, last] = [open[0]!, open[open.length - 1]!];
  const run = open.length > 1 && last.i - first.i === open.length - 1;
  const days = run ? `${NAMES[first.i]} a ${NAMES[last.i]}` : open.map((d) => NAMES[d.i]).join(", ");
  const same = open.every(
    (d) => d.opens === first.opens && d.closes === first.closes && d.breakStart === first.breakStart,
  );
  if (!same) return days;
  const pause = first.breakStart ? ` · pausa ${hour(first.breakStart)}` : "";
  return `${days}, ${hour(first.opens)} às ${hour(first.closes)}${pause}`;
}
