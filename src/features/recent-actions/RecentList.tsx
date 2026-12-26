"use client";

import { useState } from "react";
import { slotText } from "@/features/appointment-history/text";
import { addDays, todayStr } from "@/lib/dates";
import { RecentRow, type Outcome } from "./RecentRow";
import type { RecentAction } from "./rules";

/** "Hoje", "Ontem", "qui 24/12". */
function dayTitle(at: Date): string {
  const day = todayStr(at);
  if (day === todayStr()) return "Hoje";
  if (day === addDays(todayStr(), -1)) return "Ontem";
  return slotText(at).split(" · ")[0]!;
}

/** O que já foi desfeito (ou refeito) com a lista na tela: a linha original, parada no lugar, com o resultado. */
type Settled = { source: RecentAction; outcome: Outcome };

export function RecentList({
  items,
  readOnly,
  openId,
  onOpenRow,
  onChanged,
  expandable,
}: {
  items: RecentAction[];
  readOnly: boolean;
  openId: string | null;
  onOpenRow: (id: string) => void;
  onChanged: () => void;
  expandable: boolean;
}) {
  const [settled, setSettled] = useState<ReadonlyMap<string, Settled>>(new Map());
  // Saem da lista a ação original e a nova que o desfazer criou: as duas são a linha parada
  const hidden = new Set([...settled].flatMap(([id, s]) => [id, s.outcome.nextId]));
  const rows = items.filter((i) => !hidden.has(i.id));
  for (const { source } of settled.values()) {
    const older = rows.findIndex((r) => r.at <= source.at);
    rows.splice(older === -1 ? rows.length : older, 0, source);
  }

  if (!rows.length) return <p className="py-6 text-center text-base font-semibold text-muted">Nada feito nos últimos 7 dias.</p>;

  const days = new Map<string, RecentAction[]>();
  for (const row of rows) {
    const title = dayTitle(new Date(row.at));
    days.set(title, [...(days.get(title) ?? []), row]);
  }
  return [...days].map(([title, list]) => (
    <section key={title} className="grid gap-2">
      <h3 className="px-1 pt-1 text-sm font-bold text-muted">{title}</h3>
      <ul className="grid gap-2">
        {list.map((row) => {
          const outcome = settled.get(row.id)?.outcome;
          return (
            <RecentRow
              key={row.id}
              source={row}
              next={outcome ? items.find((i) => i.id === outcome.nextId) : undefined}
              outcome={outcome}
              readOnly={readOnly}
              open={expandable && openId === row.id}
              expandable={expandable}
              onToggle={() => onOpenRow(row.id)}
              onSettled={(result) => {
                setSettled((all) => new Map(all).set(row.id, { source: row, outcome: result }));
                onChanged();
              }}
              onChanged={onChanged}
            />
          );
        })}
      </ul>
    </section>
  ));
}
