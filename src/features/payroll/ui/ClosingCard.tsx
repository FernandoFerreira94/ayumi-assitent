"use client";

import { Dot } from "@/features/team/Dot";
import { payoutLine, type Payout } from "@/features/team/payout";
import { todayStr } from "@/lib/dates";
import { METHOD_LABEL, dm, money, type PayMethod } from "../format";
import { periodLabel } from "../period";
import type { ClosingLine, ClosingRecord } from "../queries";

const chip = "shrink-0 rounded-full px-2.5 py-1 text-xs font-bold";

/** Resumo do fechamento: "2 a pagar" ou "Quitado". */
export const closingStatus = (c: ClosingRecord) => {
  const due = c.lines.filter((l) => l.status === "due").length;
  return due > 0 ? { text: `${due} a pagar`, due: true } : { text: "Quitado", due: false };
};

/** Total a pagar do fechamento (as linhas de aluguel a receber ficam de fora). */
export const closingPayCents = (c: ClosingRecord) =>
  c.lines.filter((l) => l.direction === "pay").reduce((s, l) => s + l.totalCents, 0);

/**
 * Linhas de um fechamento, uma por profissional (prancha 1c e 4b). Celular: lista; desktop: colunas Profissional,
 * Total, Como recebe, Situação e ação, na mesma lista (uma só estrutura, sem tabela duplicada).
 */
export function ClosingLines({
  closing,
  payouts,
  today,
  onPay,
}: {
  closing: ClosingRecord;
  payouts: Record<string, Payout>;
  today: string;
  onPay: (line: ClosingLine) => void;
}) {
  return (
    <ul aria-label={`Fechamento ${periodLabel(closing.period, today)}`} className="divide-y divide-line">
      <li
        aria-hidden="true"
        className="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.9fr)] gap-3 px-1 py-2 text-xs font-bold uppercase tracking-wide text-muted md:grid"
      >
        <span>Profissional</span>
        <span className="text-right">Total</span>
        <span>Como recebe</span>
        <span>Situação</span>
        <span />
      </li>
      {closing.lines.map((l) => {
        const paid = l.status === "paid";
        const rent = l.direction === "receive";
        const how = payouts[l.professionalId];
        const paidDay = l.paidAt ? todayStr(new Date(l.paidAt)) : null;
        const detail = paid
          ? `${METHOD_LABEL[(l.paidMethod ?? "other") as PayMethod]}${paidDay ? ` · ${dm(paidDay)}` : ""}${l.receiptId ? " · com comprovante" : ""}`
          : how
            ? payoutLine(how)
            : "—";
        const status = paid ? (rent ? "Recebido" : "Pago") : rent ? "A receber" : "A pagar";
        return (
          <li
            key={l.id}
            className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-1 py-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.9fr)]"
          >
            <span className="contents md:flex md:items-center md:gap-3">
              <Dot name={l.name} color={null} />
              <span className="grid min-w-0">
                <b className="truncate">{l.name}</b>
                <span className="truncate text-sm font-semibold text-muted md:hidden">{detail}</span>
              </span>
            </span>
            <span className="grid text-right md:block">
              <b className={`tabular-nums ${rent ? "text-ok" : ""}`}>{money(l.totalCents)}</b>
              <span className={`${chip} ml-auto mt-0.5 w-fit md:hidden ${paid ? "bg-ok-bg text-ok" : "bg-wait-bg text-wait"}`}>
                {status}
              </span>
            </span>
            <span className="hidden truncate text-sm font-semibold text-muted md:block">{detail}</span>
            <span className="hidden md:block">
              <span className={`${chip} ${paid ? "bg-ok-bg text-ok" : "bg-wait-bg text-wait"}`}>
                {paid && paidDay ? `${status} ${dm(paidDay)}` : status}
              </span>
            </span>
            <span className="col-span-3 flex flex-wrap items-center gap-2 md:col-span-1 md:justify-end">
              {paid ? (
                <>
                  <button
                    type="button"
                    onClick={() => onPay(l)}
                    className="min-h-11 px-2 text-sm font-bold text-primary-text"
                  >
                    Detalhes
                  </button>
                  <a
                    href={`/fechamentos/${closing.id}/recibo/${l.professionalId}`}
                    target="_blank"
                    rel="noopener"
                    className="flex min-h-11 items-center px-2 text-sm font-bold text-primary-text"
                  >
                    Recibo
                  </a>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onPay(l)}
                  className="btn-tint min-h-11 rounded-full px-4 text-sm font-bold"
                >
                  {rent ? "Marcar recebido" : "Marcar pago"}
                </button>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Fechamento mais recente com a situação de cada profissional (prancha 1c e 4b). */
export function ClosingCard({
  closing,
  payouts,
  today,
  onPay,
}: {
  closing: ClosingRecord;
  payouts: Record<string, Payout>;
  today: string;
  onPay: (line: ClosingLine) => void;
}) {
  const status = closingStatus(closing);
  const label = periodLabel(closing.period, today);
  return (
    <section aria-label={`Fechamento ${label}`} className="glass min-w-0 rounded-[1.75rem] px-4 py-3 md:px-5 md:py-4">
      <div className="flex items-start justify-between gap-3 px-1 pb-1">
        <div className="min-w-0">
          <h2 className="text-sm font-bold uppercase tracking-wide text-muted">Fechamento {label}</h2>
          <p className="text-3xl font-bold tabular-nums text-primary-text">{money(closingPayCents(closing))}</p>
          <p className="text-xs font-semibold text-muted">
            Fechado em {dm(todayStr(new Date(closing.closedAt)))} · {closing.lines.length}{" "}
            {closing.lines.length === 1 ? "profissional" : "profissionais"}
          </p>
        </div>
        <span className={`${chip} ${status.due ? "bg-wait-bg text-wait" : "bg-ok-bg text-ok"}`}>{status.text}</span>
      </div>
      <ClosingLines closing={closing} payouts={payouts} today={today} onPay={onPay} />
    </section>
  );
}
