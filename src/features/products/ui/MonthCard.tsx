"use client";

import { useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { formatBRL, formatShortDate, todayStr } from "@/lib/dates";
import type { PurchaseLine } from "../core";
import type { MonthSummary } from "../rules";

export type MonthData = {
  summary: MonthSummary;
  purchases: PurchaseLine[];
  /** Custo do que está na prateleira agora */
  stockValueCents: number;
  /** Margem média de revenda (sobre o preço); null sem produto de revenda com preço e custo */
  marginPct: number | null;
  /** Nome do mês, para a folha ("dezembro") */
  monthName: string;
};

const WEEK_LABELS = ["1ª sem", "2ª sem", "3ª sem", "4ª sem"];

function Mini({
  label,
  value,
  className = "",
  only,
}: {
  label: string;
  value: string;
  className?: string;
  /** Mostra só no celular ou só no desktop (lg) */
  only?: "mobile" | "desktop";
}) {
  const display = only === "mobile" ? "grid lg:hidden" : only === "desktop" ? "hidden lg:grid" : "grid";
  return (
    <div
      role="group"
      aria-label={label}
      className={`min-w-0 content-between gap-0.5 rounded-2xl bg-soft px-3 py-2.5 ${display}`}
    >
      <span className="text-sm font-bold leading-tight text-muted">{label}</span>
      <span className={`truncate text-base font-bold tabular-nums ${className}`}>{value}</span>
    </div>
  );
}

/**
 * Card "Entrou de mercadoria": custo das compras do mês (sem lucro) com barras por semana, uso no salão,
 * parado no estoque (só celular: no desktop já é o 4º número de cima) e lucro na revenda. Perdas só se houver.
 */
export function MonthCard({ data }: { data: MonthData }) {
  const [open, setOpen] = useState(false);
  const { summary: s } = data;
  const peak = Math.max(...s.weeks, 1);

  return (
    <section aria-label="Mercadoria do mês" className="glass mb-4 grid gap-3 rounded-[1.75rem] p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wide text-muted">Entrou de mercadoria</h2>
        {data.purchases.length ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="-my-2 min-h-11 px-1 text-base font-bold text-primary-text"
          >
            Ver compras
          </button>
        ) : null}
      </div>
      <div>
        <p className="text-3xl font-bold tabular-nums text-primary-text">{formatBRL(s.inCents)}</p>
        <p className="text-sm font-semibold text-muted">
          {s.purchases
            ? `${s.inQty} un. em ${s.purchases} ${s.purchases === 1 ? "compra" : "compras"} · custo`
            : "Nenhuma compra este mês"}
        </p>
      </div>

      {s.inCents > 0 ? (
        <div aria-hidden="true" className="flex h-20 items-end gap-2.5">
          {s.weeks.map((w, i) => (
            <div key={WEEK_LABELS[i]} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span
                className={`block w-full rounded-t-xl rounded-b-md ${w ? "bg-primary" : "bg-soft"}`}
                style={{ height: w ? `${Math.max(12, Math.round((w / peak) * 56))}px` : "6px" }}
              />
              <span className="text-xs font-semibold text-muted">{WEEK_LABELS[i]}</span>
            </div>
          ))}
        </div>
      ) : null}

      <div className="grid grid-cols-3 gap-2">
        <Mini label="Usado no salão" value={formatBRL(s.usedCents)} />
        {/* No desktop o valor em estoque já é o 4º número de cima: ali entram as perdas */}
        <Mini label="Parado no estoque" value={formatBRL(data.stockValueCents)} only="mobile" />
        <Mini
          label="Perdas do mês"
          value={formatBRL(s.lossCents)}
          className={s.lossCents ? "text-fail" : ""}
          only="desktop"
        />
        <Mini
          label="Lucro na revenda"
          value={data.marginPct === null ? "—" : `${data.marginPct}%`}
          className="text-ok"
        />
      </div>
      {s.lossCents ? (
        <p className="flex justify-between rounded-2xl bg-fail-bg px-3 py-2 text-base font-bold text-fail lg:hidden">
          <span>Perdas do mês</span>
          <span className="tabular-nums">{formatBRL(s.lossCents)}</span>
        </p>
      ) : null}

      <PurchasesSheet open={open} onOpenChange={setOpen} data={data} />
    </section>
  );
}

function PurchasesSheet({
  open,
  onOpenChange,
  data,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  data: MonthData;
}) {
  const side = useSheetSide();
  const n = data.purchases.length;
  return (
    <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[92dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className="px-5 md:px-0">
            <Drawer.Title className="pb-1 text-xl font-bold">Compras de {data.monthName}</Drawer.Title>
            <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
              {n} {n === 1 ? "compra" : "compras"} · {formatBRL(data.summary.inCents)} de custo
            </Drawer.Description>
          </div>
          <div className={SHEET_SCROLL}>
            <ul className="grid">
              {data.purchases.map((p) => {
                const total = p.unitCostCents != null ? p.qty * p.unitCostCents : null;
                const sells = p.useKind !== "internal" && p.priceCents != null;
                return (
                  <li
                    key={p.id}
                    className="flex items-start justify-between gap-3 border-t border-line py-3 first:border-t-0"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{p.name}</span>
                      <span className="block text-sm font-semibold text-muted">
                        {formatShortDate(todayStr(new Date(p.occurredAt)))} · {p.qty} un.
                        {p.unitCostCents != null ? ` × ${formatBRL(p.unitCostCents)}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-bold tabular-nums">{total != null ? formatBRL(total) : "—"}</span>
                      <span className={`block text-sm font-semibold ${sells ? "text-ok" : "text-muted"}`}>
                        {sells ? `vende por ${formatBRL(p.qty * p.priceCents!)}` : "uso no salão"}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
