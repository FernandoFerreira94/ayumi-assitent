"use client";

import { useState } from "react";
import { EmptyState } from "@/components/feedback/EmptyState";
import { Botao } from "@/components/ui/Botao";
import { Icon, IconTile, type Tint } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import type { ProductRow } from "../core";
import { stockState, valueInStock, type StockState } from "../rules";
import type { SaleRow } from "@/features/sales/core";
import { openSell } from "@/features/sales/ui/open";
import { SaleDetailSheet } from "@/features/sales/ui/SaleDetailSheet";
import { SalesTab } from "@/features/sales/ui/SalesTab";
import { MonthCard, type MonthData } from "./MonthCard";
import { ProductSheet } from "./ProductSheet";
import { ProductsTable } from "./ProductsTable";
import { StockMoveSheet, type SheetKind } from "./StockMoveSheet";
import { SuggestionsSheet } from "./SuggestionsSheet";
import { Aba, Abas } from "@/components/ui/Abas";

export type ProductsTab = "produtos" | "estoque" | "vendas";
export type SalesMoney = { soldCents: number | null; profitCents: number | null; missingCost: number };
type Filter = "all" | "sale" | "internal";

const TABS: { id: ProductsTab; label: string }[] = [
  { id: "produtos", label: "Produtos" },
  { id: "estoque", label: "Estoque" },
  { id: "vendas", label: "Vendas" },
];
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Todos" },
  { id: "sale", label: "Revenda" },
  { id: "internal", label: "Uso no salão" },
];
const TINTS: Tint[] = ["pink", "lavender", "teal", "orange", "blue", "green"];

const tabClass =
  "min-h-11 flex-1 rounded-full px-2 text-base font-bold text-muted transition-colors aria-selected:bg-primary aria-selected:text-on-primary aria-selected:shadow-sm";
const chipClass =
  "escolha btn-glass inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-base font-bold aria-pressed:bg-primary aria-pressed:text-on-primary";
const card = "glass grid min-w-0 grid-cols-1 rounded-[1.75rem] px-3 py-1.5";

/** Revenda inclui "os dois"; uso no salão também. */
const inFilter = (p: ProductRow, f: Filter) =>
  f === "all" || (f === "sale" ? p.useKind !== "internal" : p.useKind !== "sale");
const stateOf = (p: ProductRow) => stockState(p.stock, p.minStock);
const needsRestock = (p: ProductRow) => stateOf(p) !== "ok";
// Cor do quadradinho estável por nome: o mesmo produto tem sempre a mesma cor
const tintOf = (name: string) => TINTS[[...name].reduce((h, c) => h + c.charCodeAt(0), 0) % TINTS.length];

const BADGE: Record<StockState, string> = {
  ok: "bg-ok-bg text-ok",
  low: "bg-wait-bg text-wait",
  out: "bg-fail-bg text-fail",
  negative: "bg-fail-bg text-fail",
};
const BADGE_HINT: Record<StockState, string> = {
  ok: "",
  low: "estoque baixo",
  out: "sem estoque",
  negative: "estoque negativo",
};

/** Selo colorido do estoque: verde ok, âmbar abaixo do mínimo, vermelho zerado ou negativo. */
export function StockBadge({ product }: { product: ProductRow }) {
  const state = stateOf(product);
  return (
    <span
      data-estado={state}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-bold tabular-nums ${BADGE[state]}`}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {product.stock} un.
      {BADGE_HINT[state] ? <span className="sr-only">, {BADGE_HINT[state]}</span> : null}
    </span>
  );
}

function subtitle(p: ProductRow): string {
  const cost = p.costCents != null ? `custo ${formatBRL(p.costCents)}` : null;
  if (p.useKind === "internal") return ["Uso no salão", cost].filter(Boolean).join(" · ");
  return [p.priceCents != null ? formatBRL(p.priceCents) : null, cost].filter(Boolean).join(" · ");
}

function ProductLine({
  product,
  onOpen,
  action,
}: {
  product: ProductRow;
  onOpen: () => void;
  action?: React.ReactNode;
}) {
  return (
    <li className="flex min-w-0 items-center gap-2">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-2.5 text-left active:bg-soft md:hover:bg-soft/50"
      >
        <IconTile name="box" tint={tintOf(product.name)} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold">{product.name}</span>
          <span className="block truncate text-sm font-semibold text-muted">{subtitle(product)}</span>
        </span>
        <StockBadge product={product} />
      </button>
      {action}
    </li>
  );
}

type MoveState = { productId: string; kind: SheetKind };

/**
 * Página Produtos: 3 números (4 no desktop, com o valor em estoque), abas Produtos · Estoque, lista com selo de
 * estoque (tabela no desktop) e as folhas de ação.
 */
export function ProductsPage({
  products,
  segments,
  initialTab,
  month,
  sales = [],
  money = { soldCents: 0, profitCents: 0, missingCost: 0 },
  readOnly = false,
  initialSale = null,
}: {
  products: ProductRow[];
  segments: string[];
  initialTab: ProductsTab;
  /** Card "Entrou de mercadoria"; some sem produto cadastrado */
  month?: MonthData;
  /** Vendas do mês (aba Vendas e faixa do QR aguardando) */
  sales?: SaleRow[];
  money?: SalesMoney;
  /** Conta só para consulta: sem o botão Vender */
  readOnly?: boolean;
  /** /produtos?venda=<id> (aviso no celular) */
  initialSale?: string | null;
}) {
  const [tab, setTab] = useState<ProductsTab>(initialTab);
  const [filter, setFilter] = useState<Filter>("all");
  // Guarda só o id: depois de salvar, a folha mostra o produto já atualizado pelo servidor
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [move, setMove] = useState<MoveState | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [saleId, setSaleId] = useState<string | null>(initialSale);

  const current = openId ? (products.find((p) => p.id === openId) ?? null) : null;
  const moving = move ? (products.find((p) => p.id === move.productId) ?? null) : null;
  const lowCount = products.filter(needsRestock).length;

  function pickTab(id: ProductsTab) {
    setTab(id);
    const url = new URL(window.location.href);
    if (id === "produtos") url.searchParams.delete("aba");
    else url.searchParams.set("aba", id);
    window.history.replaceState(window.history.state, "", url);
  }

  function startMove(productId: string, kind: SheetKind) {
    setOpenId(null);
    setMove({ productId, kind });
  }

  const shown = products.filter((p) => inFilter(p, filter));
  const sell = readOnly ? undefined : (productId?: string) => openSell({ productId });
  const waiting = sales.filter((s) => s.status === "awaiting" && (s.method === "qr_mp" || s.method === "pix_key"));
  const sold = money.soldCents === null ? null : formatBRL(money.soldCents);
  const profit = money.profitCents === null ? null : formatBRL(money.profitCents);
  // Valor grande não cabe em três colunas num celular estreito: passa para duas
  const wideValue = Math.max(sold?.length ?? 0, profit?.length ?? 0) > 9;

  function closeSale() {
    setSaleId(null);
    const url = new URL(window.location.href);
    if (!url.searchParams.has("venda")) return;
    url.searchParams.delete("venda");
    window.history.replaceState(window.history.state, "", url);
  }

  return (
    <>
      <section
        aria-label="Resumo do mês"
        className={`mb-4 grid gap-2 lg:gap-3 ${wideValue ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-3"} ${sold === null ? "lg:grid-cols-1" : profit === null ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}
      >
        {sold === null ? null : <Kpi label="Vendido no mês" value={sold} className="text-primary-text" />}
        {profit === null ? null : <Kpi label="Lucro bruto" value={profit} className="text-ok" />}
        {sold === null ? null : (
          <Kpi label="Valor em estoque (custo)" value={formatBRL(valueInStock(products))} className="text-primary-text" wideOnly />
        )}
        <Kpi label="Estoque baixo" value={String(lowCount)} className={lowCount ? "text-fail" : "text-muted"} />
      </section>
      {profit !== null && money.missingCost > 0 ? (
        <p className="-mt-2 mb-4 px-2 text-sm font-semibold text-muted">
          Lucro sem contar o custo de {money.missingCost} {money.missingCost === 1 ? "produto" : "produtos"}
        </p>
      ) : null}

      {sell && products.length ? (
        <Botao
          type="button"
          onClick={() => sell()}
          className="btn-tint mb-4 inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-full px-5 text-base font-bold lg:w-auto lg:px-8"
        >
          <Icon name="coins" size={18} />
          Vender
        </Botao>
      ) : null}

      {waiting.map((w) => (
        <button
          key={w.id}
          type="button"
          onClick={() => openSell({ saleId: w.id })}
          className="mb-3 flex min-h-14 w-full items-center gap-3 rounded-[1.4rem] bg-wait-bg px-4 py-2 text-left text-wait"
        >
          <span className="spin" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <b className="block">QR Code de {formatBRL(w.totalCents)} aguardando</b>
            <span className="block truncate text-sm font-semibold">{w.summary}. Toque para mostrar de novo</span>
          </span>
          <Icon name="chevronRight" size={18} />
        </button>
      ))}

      {month && products.length ? <MonthCard data={month} /> : null}

      <Abas
        papel="tablist"
        label="Produtos e estoque"
        value={tab}
        antes="glass mb-3 flex gap-1 rounded-full p-1"
        className="mb-3 flex"
      >
        {TABS.map((t) => (
          <Aba
            key={t.id}
            on={tab === t.id}
            role="tab"
            id={`tab-${t.id}`}
            aria-controls={`painel-${t.id}`}
            aria-selected={tab === t.id}
            onClick={() => pickTab(t.id)}
            antes={tabClass}
            className="flex-1 px-2 text-base"
          >
            {t.label}
          </Aba>
        ))}
      </Abas>

      {tab === "vendas" ? (
        <div role="tabpanel" id="painel-vendas" aria-labelledby="tab-vendas">
          <SalesTab rows={sales} onDetail={setSaleId} />
        </div>
      ) : products.length === 0 ? (
        <EmptyState
          icon="box"
          title="Nenhum produto ainda"
          description="Cadastre o que você vende e o que usa no atendimento para acompanhar o estoque."
          action={
            <div className="grid gap-2">
              <Botao
                type="button"
                onClick={() => setSuggesting(true)}
                className="btn-tint min-h-12 rounded-full px-5 text-base font-bold"
              >
                Começar com sugestões
              </Botao>
              <Botao
                type="button"
                onClick={() => setCreating(true)}
                className="btn-glass min-h-12 rounded-full px-5 text-base font-bold text-primary-text"
              >
                Cadastrar produto
              </Botao>
            </div>
          }
        />
      ) : tab === "produtos" ? (
        <div role="tabpanel" id="painel-produtos" aria-labelledby="tab-produtos" className="grid grid-cols-1 gap-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar produtos">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={chipClass}
              >
                {f.label}
                <span className="text-sm opacity-80">{products.filter((p) => inFilter(p, f.id)).length}</span>
              </button>
            ))}
          </div>
          {shown.length ? (
            <>
              <ul className={`${card} lg:hidden`}>
                {shown.map((p) => (
                  <ProductLine
                    key={p.id}
                    product={p}
                    onOpen={() => setOpenId(p.id)}
                    action={
                      sell && p.useKind !== "internal" && p.priceCents !== null ? (
                        <button
                          type="button"
                          onClick={() => sell(p.id)}
                          aria-label={`Vender ${p.name}`}
                          data-ajuda="vender-produto"
                          className="min-h-11 shrink-0 rounded-full bg-soft px-4 text-base font-bold text-primary-text"
                        >
                          Vender
                        </button>
                      ) : null
                    }
                  />
                ))}
              </ul>
              <div className="hidden lg:block">
                <ProductsTable
                  products={shown}
                  tintOf={tintOf}
                  onOpen={setOpenId}
                  onPurchase={(id) => startMove(id, "purchase")}
                  onSell={sell}
                />
              </div>
            </>
          ) : (
            <p className="px-2 py-6 text-center text-base font-semibold text-muted">Nenhum produto nesse filtro.</p>
          )}
          <Botao
            type="button"
            onClick={() => setCreating(true)}
            className="btn-glass inline-flex min-h-12 items-center justify-center gap-1.5 rounded-full px-5 text-base font-bold text-primary-text lg:justify-self-start"
          >
            <Icon name="plus" size={18} />
            Cadastrar produto
          </Botao>
        </div>
      ) : (
        <div role="tabpanel" id="painel-estoque" aria-labelledby="tab-estoque" className="grid gap-4">
          <StockList
            title="Precisa repor"
            items={products.filter(needsRestock)}
            empty="Nada abaixo do mínimo."
            onOpen={setOpenId}
            onCount={(id) => startMove(id, "count")}
          />
          <StockList title="Todos" items={products} onOpen={setOpenId} onCount={(id) => startMove(id, "count")} />
        </div>
      )}

      <ProductSheet
        product={current}
        creating={creating}
        categories={[...new Set(products.map((p) => p.category).filter((c): c is string => !!c))].sort((a, b) =>
          a.localeCompare(b, "pt-BR"),
        )}
        onClose={() => {
          setOpenId(null);
          setCreating(false);
        }}
        onMove={startMove}
        onSell={
          sell &&
          ((id) => {
            setOpenId(null);
            sell(id);
          })
        }
      />
      <SaleDetailSheet saleId={saleId} onClose={closeSale} />
      <StockMoveSheet product={moving} kind={move?.kind ?? "purchase"} onClose={() => setMove(null)} />
      <SuggestionsSheet open={suggesting} onOpenChange={setSuggesting} segments={segments} />
    </>
  );
}

function Kpi({
  label,
  value,
  className,
  wideOnly = false,
}: {
  label: string;
  value: string;
  className: string;
  /** Só no desktop: no celular cabem 3 números por linha. */
  wideOnly?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`glass min-w-0 content-between gap-1 rounded-3xl px-3 py-3 lg:px-4 ${wideOnly ? "hidden lg:grid" : "grid"}`}
    >
      <span className="text-xs font-bold uppercase leading-tight tracking-wide text-muted">{label}</span>
      <span className={`truncate text-xl font-bold tabular-nums lg:text-2xl ${className}`}>{value}</span>
    </div>
  );
}

function StockList({
  title,
  items,
  empty,
  onOpen,
  onCount,
}: {
  title: string;
  items: ProductRow[];
  empty?: string;
  onOpen: (id: string) => void;
  onCount: (id: string) => void;
}) {
  return (
    <section aria-label={title} className="grid gap-2">
      <h2 className="px-2 text-sm font-bold uppercase tracking-wide text-muted">{title}</h2>
      {items.length ? (
        <ul className={card}>
          {items.map((p) => (
            <ProductLine
              key={p.id}
              product={p}
              onOpen={() => onOpen(p.id)}
              action={
                <button
                  type="button"
                  onClick={() => onCount(p.id)}
                  aria-label={`Contei ${p.name}`}
                  className="btn-glass min-h-11 shrink-0 rounded-full px-4 text-base font-bold text-primary-text"
                >
                  Contei
                </button>
              }
            />
          ))}
        </ul>
      ) : (
        <p className="px-2 text-base font-semibold text-muted">{empty}</p>
      )}
    </section>
  );
}
