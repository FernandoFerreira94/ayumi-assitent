"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { ChipVidro } from "@/components/ui/ChipVidro";
import { useGlass } from "@/features/glass/useGlass";
import { Dot } from "@/features/team/Dot";

type Block = { id: string; name: string; color: string | null; count: number; head?: ReactNode; content: ReactNode };

/** Pendências por profissional: chips que filtram os blocos (só nesta tela, sem cookie). */
export function PendenciasBoard({ total, blocks }: { total: number; blocks: Block[] }) {
  const glass = useGlass();
  const [selected, setSelected] = useState<string | null>(null);
  // A profissional escolhida pode sumir (inativa sem pendência): volta para todas
  const current = blocks.some((b) => b.id === selected) ? selected : null;
  const chip = (id: string | null) =>
    `inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full py-1 pr-3.5 text-sm font-bold ${
      id ? "pl-1.5" : "pl-3.5"
    } ${current === id ? "bg-primary text-white" : "bg-soft text-primary-text"}`;

  return (
    <div className="grid grid-cols-1 gap-5">
      <div data-keep-open="" role="group" aria-label="Pendências de qual profissional" className="flex gap-2 overflow-x-auto pb-1">
        {glass ? (
          <ChipVidro on={current === null} onClick={() => setSelected(null)}>
            Todos <span className="text-xs">{total}</span>
          </ChipVidro>
        ) : (
          <button type="button" aria-pressed={current === null} onClick={() => setSelected(null)} className={chip(null)}>
            Todos <span className="text-xs opacity-80">{total}</span>
          </button>
        )}
        {blocks.map((b) => glass ? (
          <ChipVidro key={b.id} on={current === b.id} onClick={() => setSelected(b.id)}>
            {current === b.id ? null : <Dot name={b.name} color={b.color} size="sm" />}
            {b.name} <span className="text-xs">{b.count}</span>
          </ChipVidro>
        ) : (
          <button
            key={b.id}
            type="button"
            aria-pressed={current === b.id}
            onClick={() => setSelected(b.id)}
            className={chip(b.id)}
          >
            <Dot name={b.name} color={b.color} size="sm" />
            {b.name} <span className="text-xs opacity-80">{b.count}</span>
          </button>
        ))}
      </div>
      {blocks
        .filter((b) => current === null || b.id === current)
        .map((b) => (
          <section key={b.id} aria-labelledby={`pend-${b.id}`} className="grid grid-cols-1 gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Dot name={b.name} color={b.color} />
              <h2 id={`pend-${b.id}`} className="text-lg font-bold">
                {b.name}
              </h2>
              <span className="text-sm font-bold text-muted">
                {b.count === 1 ? "1 pendência" : `${b.count} pendências`}
              </span>
              <div className="ml-auto">{b.head}</div>
            </div>
            {b.count === 0 ? (
              <p className="glass flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold text-muted">
                <Icon name="checkCircle" size={18} />
                Tudo em dia com a {b.name}.
              </p>
            ) : (
              b.content
            )}
          </section>
        ))}
    </div>
  );
}
