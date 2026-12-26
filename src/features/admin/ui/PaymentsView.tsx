"use client";

import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { CampoLista } from "@/components/ui/CampoLista";
import { Botao } from "@/components/ui/Botao";
import type { PaymentMethod, PaymentRow, PaymentStatus } from "../types";
import { fmtDate, formatBRL, METHOD_LABEL, PAY_STATUS } from "./format";
import { PaymentBadge } from "./StatusBadge";
import { adminFigure } from "./styles";
import { AdminBlock, AdminBlockBody, adminRow, adminRows } from "./AdminBlock";

const MethodIcon = ({ m }: { m: PaymentMethod }) => (
  <Icon name={m === "pix" ? "coins" : "wallet"} size={16} className="text-muted" />
);

const select =
  "min-h-11 w-full rounded-2xl border-[1.5px] border-line bg-surface px-3 text-base font-semibold focus:border-primary focus:outline-none";

/** Pagamentos do mês com filtro de situação e forma. Tabela no desktop, cartões no celular. */
export function PaymentsView({ payments, exportHref }: { payments: PaymentRow[]; exportHref: string }) {
  const [status, setStatus] = useState<PaymentStatus | "">("");
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const list = useMemo(
    () => payments.filter((p) => (!status || p.status === status) && (!method || p.method === method)),
    [payments, status, method],
  );

  return (
    <AdminBlock
      id="pagamentos"
      title="Pagamentos"
      icon="list"
      tint="lavender"
      aside={
        <Botao como="a" href={exportHref} download className="btn-glass flex min-h-11 items-center gap-2 rounded-2xl px-3 text-sm font-bold">
          <Icon name="download" size={18} /> Exportar CSV
        </Botao>
      }
    >
      <AdminBlockBody className="grid-cols-2 sm:max-w-md">
        <label>
          <span className="sr-only">Situação</span>
          <CampoLista<PaymentStatus | "">
            ariaLabel="Situação"
            value={status}
            onChange={setStatus}
            className={select}
            opcoes={[
              { value: "", label: "Todas as situações" },
              ...(Object.keys(PAY_STATUS) as PaymentStatus[]).map((s) => ({ value: s, label: PAY_STATUS[s].label })),
            ]}
          />
        </label>
        <label>
          <span className="sr-only">Forma de pagamento</span>
          <CampoLista<PaymentMethod | "">
            ariaLabel="Forma de pagamento"
            value={method}
            onChange={setMethod}
            className={select}
            opcoes={[
              { value: "", label: "Cartão e Pix" },
              { value: "card", label: "Cartão" },
              { value: "pix", label: "Pix" },
            ]}
          />
        </label>
      </AdminBlockBody>

      <p className="border-t border-line px-4 py-2 text-sm font-semibold text-muted" aria-live="polite">
        {list.length} {list.length === 1 ? "pagamento" : "pagamentos"}
      </p>

      {!list.length ? (
        <p className="border-t border-line p-4 font-semibold text-muted">Nenhum pagamento</p>
      ) : (
        <>
          <ul className={`border-t border-line lg:hidden ${adminRows}`}>
            {list.map((p) => (
              <li key={p.paymentId} className={`grid grid-cols-1 gap-1 ${adminRow}`}>
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate font-bold">{p.salonName}</span>
                  <PaymentBadge status={p.status} />
                </span>
                <span className="flex items-center justify-between gap-2 text-sm font-semibold text-muted">
                  <span className="flex items-center gap-1.5">
                    <MethodIcon m={p.method} />
                    {fmtDate(p.paidAt ?? p.createdAt)} · {METHOD_LABEL[p.method]}
                  </span>
                  <span className={`${adminFigure} text-lg text-fg`}>{formatBRL(p.amountCents)}</span>
                </span>
                {p.feeCents !== null ? (
                  <span className="text-xs font-semibold text-muted tabular-nums">
                    Taxa {formatBRL(p.feeCents)} · líquido <strong className="text-ok">{formatBRL(p.netCents ?? 0)}</strong>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto border-t border-line lg:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-bg text-xs font-bold uppercase tracking-wide text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3">Data</th>
                  <th scope="col" className="px-4 py-3">Estabelecimento</th>
                  <th scope="col" className="px-4 py-3">Forma</th>
                  <th scope="col" className="px-4 py-3">Situação</th>
                  <th scope="col" className="px-4 py-3 text-right">Valor</th>
                  <th scope="col" className="px-4 py-3 text-right">Taxa</th>
                  <th scope="col" className="px-4 py-3 text-right">Líquido</th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.paymentId} className="border-b border-line last:border-0">
                    <td className="px-4 py-3 font-semibold tabular-nums">{fmtDate(p.paidAt ?? p.createdAt)}</td>
                    <td className="px-4 py-3 font-bold">{p.salonName}</td>
                    <td className="px-4 py-3 font-semibold">
                      <span className="flex items-center gap-1.5">
                        <MethodIcon m={p.method} />
                        {METHOD_LABEL[p.method]}
                      </span>
                    </td>
                    <td className="px-4 py-3"><PaymentBadge status={p.status} /></td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">{formatBRL(p.amountCents)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-muted tabular-nums">
                      {p.feeCents === null ? "—" : formatBRL(p.feeCents)}
                    </td>
                    <td className={`px-4 py-3 text-right text-base ${adminFigure} ${p.netCents === null ? "text-muted" : "text-ok"}`}>
                      {p.netCents === null ? "—" : formatBRL(p.netCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </AdminBlock>
  );
}
