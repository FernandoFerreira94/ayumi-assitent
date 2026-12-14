import type { Pendencias } from "./pendencias";

export type PendKind = "remarcar" | "fechar" | "confirmar" | "google";
export type PendItem = { kind: PendKind; row: Pendencias["toClose"][number] };
export type PendGroup = { id: string; name: string; color: string | null; items: PendItem[]; toClose: number };

/** Remarcar, fechar, confirmar, Google; dentro de cada tipo, por horário. */
export function flattenPendencias(p: Pendencias): PendItem[] {
  const of = (kind: PendKind, rows: Pendencias["toClose"]) =>
    [...rows].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()).map((row) => ({ kind, row }));
  return [
    ...of("remarcar", p.toReschedule),
    ...of("fechar", p.toClose),
    ...of("confirmar", p.toConfirm),
    ...of("google", p.unsynced),
  ];
}

export function groupPendencias(
  p: Pendencias,
  pros: { id: string; name: string; color: string | null; active: boolean }[],
  grouped: boolean,
): { grouped: boolean; items: PendItem[]; groups: PendGroup[] } {
  const items = flattenPendencias(p);
  if (!grouped) return { grouped, items, groups: [] };
  const groups = pros.flatMap(({ id, name, color, active }) => {
    const own = items.filter((i) => i.row.professionalId === id);
    // Inativa só aparece se ainda tiver pendência, senão a pendência sumiria da tela
    if (!active && own.length === 0) return [];
    return [{ id, name, color, items: own, toClose: own.filter((i) => i.kind === "fechar").length }];
  });
  return { grouped, items, groups };
}
