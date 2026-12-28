"use client";

import { IconTile, type IconName, type Tint } from "@/components/ui/Icon";
import { formatBRL, todayStr } from "@/lib/dates";
import type { SaleRow } from "../core";
import type { SaleMethod, SaleStatus } from "../rules";
import { openSell } from "./open";

export const METHOD: Record<SaleMethod, { nome: string; icon: IconName }> = {
  qr_mp: { nome: "QR Code Pix", icon: "pix" },
  pix_key: { nome: "QR Code Pix", icon: "pix" },
  pix: { nome: "Pix", icon: "pix" },
  dinheiro: { nome: "Dinheiro", icon: "coins" },
  cartao: { nome: "Cartão", icon: "card" },
};

export const STATUS: Record<SaleStatus, { nome: string; badge: string; tint: Tint }> = {
  awaiting: { nome: "Aguardando", badge: "bg-wait-bg text-wait", tint: "lavender" },
  paid: { nome: "Pago", badge: "bg-ok-bg text-ok", tint: "green" },
  review: { nome: "Conferir", badge: "bg-wait-bg text-wait", tint: "orange" },
  cancelled: { nome: "Cancelada", badge: "bg-fail-bg text-fail", tint: "lavender" },
  expired: { nome: "Vencida", badge: "bg-soft text-muted", tint: "lavender" },
  refunded: { nome: "Devolvida", badge: "bg-soft text-muted", tint: "lavender" },
};

const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "long" });
const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const riscado = (s: SaleStatus) => (s === "cancelled" || s === "expired" || s === "refunded" ? "text-muted line-through" : "");
const th = "px-3 py-3 xl:px-4 text-xs font-bold uppercase tracking-wide text-muted";

function Selo({ status }: { status: SaleStatus }) {
  return (
    <span className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-sm font-bold ${STATUS[status].badge}`}>
      {STATUS[status].nome}
    </span>
  );
}

/** QR aguardando abre o QR; o resto abre o detalhe. */
export const openRow = (r: SaleRow, onDetail: (id: string) => void) =>
  r.status === "awaiting" && (r.method === "qr_mp" || r.method === "pix_key")
    ? openSell({ saleId: r.id })
    : onDetail(r.id);

/** Vendas do mês: lista por dia no celular, tabela no desktop. */
export function SalesTab({ rows, onDetail }: { rows: SaleRow[]; onDetail: (id: string) => void }) {
  if (!rows.length)
    return <p className="px-2 py-6 text-center text-base font-semibold text-muted">Nenhuma venda neste mês.</p>;
  const when = (r: SaleRow) => new Date(r.paidAt ?? r.createdAt);
  const hoje = todayStr();
  const nomeDia = (d: Date) => (todayStr(d) === hoje ? "Hoje" : dia.format(d));
  const dias = new Map<string, SaleRow[]>();
  for (const r of rows) dias.set(nomeDia(when(r)), [...(dias.get(nomeDia(when(r))) ?? []), r]);
  return (
    <>
      <div className="grid grid-cols-1 gap-3 lg:hidden">
        {[...dias].map(([nome, list]) => (
          <section key={nome} aria-label={nome} className="glass grid min-w-0 grid-cols-1 rounded-[1.75rem] px-3 py-1.5">
            <h2 className="px-2 pt-2 text-sm font-bold text-muted">{nome}</h2>
            <ul>
              {list.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    data-venda={r.id}
                    onClick={() => openRow(r, onDetail)}
                    className="flex min-h-16 w-full min-w-0 items-center gap-3 rounded-2xl px-2 py-2.5 text-left active:bg-soft"
                  >
                    <IconTile name={METHOD[r.method].icon} tint={STATUS[r.status].tint} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{r.summary}</span>
                      <span className="block truncate text-sm font-semibold text-muted">
                        {r.client ?? "Venda avulsa"} · {hora.format(when(r))}
                      </span>
                    </span>
                    <span className="grid shrink-0 justify-items-end gap-0.5">
                      <b className={`tabular-nums ${riscado(r.status)}`}>{formatBRL(r.totalCents)}</b>
                      <Selo status={r.status} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="glass hidden overflow-x-auto rounded-[1.75rem] lg:block">
        <table className="w-full text-left text-base">
          <caption className="sr-only">Vendas do mês</caption>
          <thead className="border-b border-line">
            <tr>
              <th scope="col" className={th}>Venda</th>
              <th scope="col" className={th}>Quando</th>
              <th scope="col" className={th}>Forma</th>
              <th scope="col" className={th}>Situação</th>
              <th scope="col" className={`${th} text-right`}>Valor</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-line last:border-0">
                <td className="px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => openRow(r, onDetail)}
                    className="flex min-h-12 w-full min-w-0 items-center gap-3 rounded-2xl px-2 text-left hover:bg-soft/50"
                  >
                    <IconTile name={METHOD[r.method].icon} tint={STATUS[r.status].tint} />
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{r.summary}</span>
                      <span className="block truncate text-sm font-semibold text-muted">{r.client ?? "Venda avulsa"}</span>
                    </span>
                  </button>
                </td>
                <td className="whitespace-nowrap px-3 py-3 font-semibold text-muted xl:px-4">
                  {nomeDia(when(r))}, {hora.format(when(r))}
                </td>
                <td className="whitespace-nowrap px-3 py-3 font-semibold xl:px-4">{METHOD[r.method].nome}</td>
                <td className="px-3 py-3 xl:px-4">
                  <Selo status={r.status} />
                </td>
                <td className={`whitespace-nowrap px-3 py-3 text-right font-bold tabular-nums xl:px-4 ${riscado(r.status)}`}>
                  {formatBRL(r.totalCents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
