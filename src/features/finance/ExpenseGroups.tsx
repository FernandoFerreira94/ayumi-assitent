"use client";

import { useState } from "react";
import { IconTile } from "@/components/ui/Icon";
import { formatBRL, formatShortDate } from "@/lib/dates";
import { catalog, findCat, type CustomCategoryRow } from "./category-ui";
import { EditExpenseSheet, FixedBadge } from "./EditExpenseSheet";
import { expenseSlices, groupByCategory, type ExpenseRow } from "./expenses";
import { sliceColor } from "./ServicePie";

/** Dentro de uma categoria aberta, mostra até aqui e oferece "Mostrar mais". */
const PAGE = 8;

const Chevron = ({ open }: { open?: boolean }) => (
  <svg
    viewBox="0 0 24 24"
    className={`size-4 shrink-0 text-muted transition-transform duration-300 ease-out motion-reduce:transition-none ${open ? "rotate-90" : ""}`}
    fill="none"
    stroke="currentColor"
    strokeWidth="2.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M9 5l7 7-7 7" />
  </svg>
);

/**
 * Gastos do mês em acordeão por categoria (fechado = uma linha por categoria, com total e quantidade).
 * Com muitos gastos a tela não vira uma lista sem fim. Tocar num gasto abre a folha de editar.
 */
export function ExpenseGroups({
  rows,
  molds,
  categories,
  today,
}: {
  rows: ExpenseRow[];
  molds: Record<string, number>;
  categories: CustomCategoryRow[];
  today: string;
}) {
  const cats = catalog(categories);
  const groups = groupByCategory(rows, cats);
  const total = rows.reduce((s, r) => s + r.amountCents, 0);
  // Mesma cor da fatia no gráfico logo acima: a barra liga a linha à fatia
  const slices = expenseSlices(rows, cats);
  const colorOf = (label: string) => {
    const i = slices.findIndex((x) => x.name === label);
    return i < 0 ? undefined : sliceColor("expense", slices[i], i);
  };
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [more, setMore] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<ExpenseRow | null>(null);
  const flip = (set: Set<string>, k: string) => {
    const n = new Set(set);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    return n;
  };

  return (
    <>
      <ul className="-mx-2 grid grid-cols-1">
        {groups.map((g) => {
          const isOpen = open.has(g.category);
          const ui = findCat(cats, g.category);
          const panel = `gastos-${g.category}`;
          const shown = more.has(g.category) ? g.rows : g.rows.slice(0, PAGE);
          const share = total ? Math.max(2, Math.round((g.cents / total) * 100)) : 0;
          return (
            <li key={g.category} className="border-b border-line/60 last:border-b-0">
              <h3>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panel}
                  onClick={() => setOpen((s) => flip(s, g.category))}
                  className="flex min-h-16 w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left active:bg-soft md:hover:bg-soft/50"
                >
                  <IconTile name={ui.icon} tint={ui.tint} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate font-bold">{g.label}</span>
                      <span className="shrink-0 text-xs font-semibold text-muted">
                        {g.rows.length} {g.rows.length === 1 ? "despesa" : "despesas"}
                      </span>
                    </span>
                    {/* Quanto a categoria pesa no mês: barra fina, o valor exato fica escrito ao lado */}
                    <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-soft" aria-hidden="true">
                      <span
                        className="block h-full rounded-full bg-primary/70"
                        style={{ width: `${share}%`, background: colorOf(g.label) }}
                      />
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-bold tabular-nums">{formatBRL(g.cents)}</span>
                    <span className="block text-xs font-semibold text-muted tabular-nums">
                      {total ? Math.round((g.cents / total) * 100) : 0}%
                    </span>
                  </span>
                  <Chevron open={isOpen} />
                </button>
              </h3>
              <div
                id={panel}
                role="region"
                aria-label={`Despesas de ${g.label}`}
                inert={!isOpen}
                className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
              >
                <div className="min-h-0 overflow-hidden">
                  <ul className="mb-2 ml-[52px] grid grid-cols-1 divide-y divide-line/60 rounded-2xl bg-white/50 px-3">
                    {shown.map((e) => (
                      <li key={e.id}>
                        <button
                          type="button"
                          onClick={() => setEditing(e)}
                          className="flex min-h-13 w-full items-center gap-2 py-2 text-left"
                          aria-label={`Editar ${e.note || g.label}, ${formatBRL(e.amountCents)}`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-sm font-bold">{e.note || g.label}</span>
                              {e.recurringId ? <FixedBadge /> : null}
                            </span>
                            <span className="block text-xs font-semibold text-muted">{formatShortDate(e.spentOn)}</span>
                          </span>
                          <span className="text-sm font-bold tabular-nums">{formatBRL(e.amountCents)}</span>
                          <Chevron />
                        </button>
                      </li>
                    ))}
                    {g.rows.length > PAGE ? (
                      <li>
                        <button
                          type="button"
                          onClick={() => setMore((s) => flip(s, g.category))}
                          className="min-h-11 w-full text-center text-sm font-bold text-primary-text"
                        >
                          {more.has(g.category) ? "Mostrar menos" : `Mostrar mais ${g.rows.length - PAGE}`}
                        </button>
                      </li>
                    ) : null}
                  </ul>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <EditExpenseSheet
        expense={editing}
        moldCents={editing?.recurringId ? molds[editing.recurringId] : undefined}
        onClose={() => setEditing(null)}
        categories={categories}
        today={today}
      />
    </>
  );
}
