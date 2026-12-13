import { formatShortDate, todayStr } from "@/lib/dates";
import type { FichaVersion } from "./core";
import { fichaSummary, type ColorData, type FichaKind, type LashData } from "./rules";

export type FichaView = { id: string; day: string; summary: string; data: LashData | ColorData };
export type FichaBlockData = { kind: FichaKind; last: FichaView | null; count: number };

// Fica fora de actions.ts porque um arquivo "use server" só pode exportar ações assíncronas.
export const toFichaView = (v: FichaVersion): FichaView => ({
  id: v.id,
  day: formatShortDate(todayStr(v.createdAt)),
  summary: fichaSummary(v.kind, v.data),
  data: v.data,
});

export const fichaBlocks = (cards: { kind: FichaKind; last: FichaVersion | null; count: number }[]): FichaBlockData[] =>
  cards.map((c) => ({ kind: c.kind, last: c.last ? toFichaView(c.last) : null, count: c.count }));
