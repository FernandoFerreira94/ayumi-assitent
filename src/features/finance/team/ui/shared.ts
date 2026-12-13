// Textos e cores que a lista, o painel e a folha da aba Equipe usam juntos.
import { shiftMonth } from "@/features/finance/period";
import { isServiceColor } from "@/features/services/catalog";
import { formatBRL, formatMonthYear } from "@/lib/dates";
import type { TeamPro } from "../core";

export const card = "glass grid min-w-0 grid-cols-1 content-start gap-3 rounded-[1.75rem] px-5 py-4";
export const h2 = "text-xs font-bold uppercase tracking-wide text-muted";

export const solidColor = (color: string) => `var(--svc-${isServiceColor(color) ? color : "lav"})`;

/** A dona se vê como "Você". */
export const proName = (p: TeamPro) => (p.isOwner ? "Você" : p.name);

const BOND = { employee: "CLT", partner: "Parceria", rent: "Aluguel" } as const;
export const bondLabel = (p: TeamPro) => {
  if (p.isOwner) return "Responsável";
  return p.bond === "rent" && p.rentCents > 0 ? `Aluguel ${formatBRL(p.rentCents)}` : BOND[p.bond];
};

export const monthName = (ym: string) => formatMonthYear(`${ym}-01`).split(" ")[0]!.toLowerCase();

/** "▲ 12% sobre novembro"; sem mês anterior não há o que comparar. */
export function change(current: number, previous: number, ym: string) {
  if (!previous) return null;
  const pct = Math.round(((current - previous) * 100) / previous);
  const arrow = pct > 0 ? "▲" : pct < 0 ? "▼" : "=";
  return {
    text: `${arrow} ${Math.abs(pct)}% sobre ${monthName(shiftMonth(ym, -1))}`,
    tone: pct < 0 ? "text-fail" : pct > 0 ? "text-ok" : "text-muted",
  };
}
