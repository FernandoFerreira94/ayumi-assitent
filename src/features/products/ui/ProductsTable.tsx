"use client";

import { IconTile, type Tint } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import type { ProductRow } from "../core";
import { marginPct, type UseKind } from "../rules";
import { StockBadge } from "./ProductsPage";

const KIND_LABEL: Record<UseKind, string> = { sale: "Revenda", internal: "Uso no salão", both: "Os dois" };
const money = (cents: number | null) => (cents != null ? formatBRL(cents) : "—");
const th = "px-3 py-3 xl:px-4 text-xs font-bold uppercase tracking-wide text-muted";

/** Tabela de produtos do desktop (`lg`); no celular a mesma informação fica na lista com selo. */
export function ProductsTable({
  products,
  tintOf,
  onOpen,
  onPurchase,
  onSell,
}: {
  products: ProductRow[];
  tintOf: (name: string) => Tint;
  onOpen: (id: string) => void;
  onPurchase: (id: string) => void;
  onSell?: (id: string) => void;
}) {
  return (
    <div data-tabela-produtos className="glass overflow-x-auto rounded-[1.75rem]">
      <table className="w-full text-left text-base">
        <caption className="sr-only">Produtos com estoque, custo, preço e margem</caption>
        <thead className="border-b border-line">
          <tr>
            <th scope="col" className={th}>
              Produto
            </th>
            <th scope="col" className={`${th} hidden xl:table-cell`}>
              Tipo
            </th>
            <th scope="col" className={th}>
              Estoque
            </th>
            <th scope="col" className={`${th} text-right`}>
              Custo
            </th>
            <th scope="col" className={`${th} text-right`}>
              Preço
            </th>
            <th scope="col" className={`${th} text-right`}>
              Margem
            </th>
            <th scope="col" className={`${th} hidden text-right xl:table-cell`}>
              Vendidos no mês
            </th>
            <th scope="col" className={th}>
              <span className="sr-only">Ações</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {products.map((p) => {
            const margin = p.useKind === "internal" ? null : marginPct(p.priceCents, p.costCents);
            return (
              <tr key={p.id} className="border-b border-line last:border-0">
                <td className="px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => onOpen(p.id)}
                    className="flex min-h-12 w-full min-w-0 items-center gap-3 rounded-2xl px-2 text-left hover:bg-soft/50"
                  >
                    <IconTile name="box" tint={tintOf(p.name)} />
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{p.name}</span>
                      {p.category ? (
                        <span className="block truncate text-sm font-semibold text-muted">{p.category}</span>
                      ) : null}
                      {/* Abaixo de xl as colunas Tipo e Vendidos somem; a informação vem aqui */}
                      <span className="block truncate text-sm font-semibold text-muted xl:hidden">
                        {KIND_LABEL[p.useKind]} · {p.soldThisMonth} vendidos no mês
                      </span>
                    </span>
                  </button>
                </td>
                <td className="hidden whitespace-nowrap px-3 py-3 font-semibold text-muted xl:table-cell xl:px-4">
                  {KIND_LABEL[p.useKind]}
                </td>
                <td className="px-3 py-3 xl:px-4">
                  <StockBadge product={p} />
                </td>
                <td className="whitespace-nowrap px-3 py-3 xl:px-4 text-right font-semibold tabular-nums">
                  {money(p.costCents)}
                </td>
                <td className="whitespace-nowrap px-3 py-3 xl:px-4 text-right font-bold tabular-nums">
                  {p.useKind === "internal" ? "—" : money(p.priceCents)}
                </td>
                <td
                  className={`whitespace-nowrap px-3 py-3 xl:px-4 text-right font-bold tabular-nums ${
                    margin == null ? "text-muted" : margin < 0 ? "text-fail" : "text-ok"
                  }`}
                >
                  {margin == null ? "—" : `${margin}%`}
                </td>
                <td className="hidden px-3 py-3 text-right font-semibold tabular-nums xl:table-cell xl:px-4">
                  {p.soldThisMonth}
                </td>
                <td className="px-3 py-3 xl:px-4 text-right">
                  {/* Abaixo de xl os botões empilham: lado a lado a tabela não cabe no tablet deitado */}
                  <div className="inline-flex flex-col items-stretch gap-1 xl:flex-row xl:gap-2">
                    {onSell && p.useKind !== "internal" && p.priceCents !== null ? (
                      <button
                        type="button"
                        onClick={() => onSell(p.id)}
                        aria-label={`Vender ${p.name}`}
                        data-ajuda="vender-produto"
                        className="min-h-11 whitespace-nowrap rounded-full bg-soft px-4 text-base font-bold text-primary-text"
                      >
                        Vender
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onPurchase(p.id)}
                      aria-label={`Chegou mercadoria: ${p.name}`}
                      className="btn-glass min-h-11 whitespace-nowrap rounded-full px-4 text-base font-bold text-primary-text"
                    >
                      Chegou mercadoria
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
