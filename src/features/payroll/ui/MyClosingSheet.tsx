"use client";

import { todayStr } from "@/lib/dates";
import { Botao } from "@/components/ui/Botao";
import { METHOD_LABEL, dm, money, signedMoney, type PayMethod } from "../format";
import { periodLabel } from "../period";
import type { ClosingRecord } from "../queries";
import { PayrollSheet } from "./PayrollSheet";

const row = "flex items-baseline justify-between gap-3 py-2";

/**
 * Relatório do período para a profissional (prancha 3b): o que recebeu, de onde veio, ajustes, serviços e dias.
 * "Recibo (PDF)" só depois do pagamento registrado; "Ver comprovante" só se a dona anexou.
 */
export function MyClosingSheet({
  closing,
  today,
  open,
  onOpenChange,
}: {
  closing: ClosingRecord | null;
  today: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const l = closing?.lines[0] ?? null;
  return (
    <PayrollSheet
      open={open && closing != null && l != null}
      onOpenChange={onOpenChange}
      title={closing ? periodLabel(closing.period, today) : "Fechamento"}
      description={l?.status === "paid" ? "Pagamento registrado." : "Relatório do período."}
    >
      {closing && l ? <Report closing={closing} /> : null}
    </PayrollSheet>
  );
}

function Report({ closing }: { closing: ClosingRecord }) {
  const l = closing.lines[0]!;
  const paid = l.status === "paid";
  const rent = l.direction === "receive";
  const paidDay = l.paidAt ? todayStr(new Date(l.paidAt)) : null;
  const label = rent ? (paid ? "Aluguel pago" : "Aluguel a pagar") : paid ? "Você recebeu" : "A receber";
  const detail = paid
    ? `${METHOD_LABEL[(l.paidMethod ?? "other") as PayMethod]}${paidDay ? ` em ${dm(paidDay)}` : ""}${l.receiptId ? " · comprovante anexado" : ""}`
    : `Fechado em ${dm(todayStr(new Date(closing.closedAt)))}. O pagamento ainda não foi registrado.`;

  return (
    <div className="grid gap-3">
      <div className="rounded-2xl bg-soft px-4 py-3">
        <p className="text-xs font-bold uppercase tracking-wide text-muted">{label}</p>
        <p className={`text-4xl font-bold tabular-nums ${rent ? "text-wait" : "text-ok"}`}>{money(l.totalCents)}</p>
        <p className="text-sm font-semibold text-muted">{detail}</p>
        {l.note ? <p className="text-sm font-semibold text-muted">{l.note}</p> : null}
      </div>

      <dl className="divide-y divide-line text-sm font-semibold">
        <div className={row}>
          <dt className="text-muted">Recebido dos clientes</dt>
          <dd className="font-bold tabular-nums">{money(l.receivedCents)}</dd>
        </div>
        <div className={row}>
          <dt className="text-muted">{rent ? "Aluguel do período" : "Sua parte"}</dt>
          <dd className="font-bold tabular-nums">{money(rent ? l.rentCents : l.shareCents)}</dd>
        </div>
        <div className={row}>
          <dt className="text-muted">Ajustes</dt>
          <dd className="font-bold tabular-nums">{l.adjustCents === 0 ? money(0) : signedMoney(l.adjustCents)}</dd>
        </div>
      </dl>
      {l.adjustments.length > 0 ? (
        <ul className="grid gap-1 text-sm font-semibold text-muted">
          {l.adjustments.map((a, i) => (
            <li key={i}>
              {signedMoney(a.amountCents)} · {a.reason}
            </li>
          ))}
        </ul>
      ) : null}
      {l.salaryCents != null ? (
        <p className="text-sm font-semibold text-muted">Salário {money(l.salaryCents)} (fora do sistema)</p>
      ) : null}

      <div className="grid gap-1">
        <p className="text-sm font-bold">
          Atendimentos <span className="tabular-nums">{l.appointments}</span>
        </p>
        {l.detail.services.length > 0 ? (
          <p className="text-sm font-semibold text-muted">
            {l.detail.services.map((s) => `${s.name} ${s.count}`).join(" · ")}
          </p>
        ) : null}
      </div>
      {l.detail.days.length > 0 ? (
        <details className="rounded-2xl border border-line px-4 py-2">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold">Atendimentos por dia</summary>
          <ul className="grid gap-1 pb-2 text-sm font-semibold">
            {l.detail.days.map((d) => (
              <li key={d.date} className="flex justify-between">
                <span>{dm(d.date)}</span>
                <span className="tabular-nums">{d.count}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <div className="grid gap-2">
        {l.receiptId ? (
          <Botao como="a"
            href={`/api/payroll/receipts/${l.receiptId}`}
            target="_blank"
            rel="noopener"
            className="btn-glass flex min-h-12 items-center justify-center rounded-full font-bold"
          >
            Ver comprovante
          </Botao>
        ) : null}
        {paid ? (
          <Botao como="a"
            href={`/fechamentos/${closing.id}/recibo/${l.professionalId}`}
            target="_blank"
            rel="noopener"
            className="btn-tint flex min-h-12 items-center justify-center rounded-full font-bold"
          >
            Recibo (PDF)
          </Botao>
        ) : null}
      </div>
    </div>
  );
}
