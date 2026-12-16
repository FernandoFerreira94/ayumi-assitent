"use client";

import { useState } from "react";
import { todayStr } from "@/lib/dates";
import { METHOD_LABEL, dm, money, type PayMethod } from "../format";
import { periodLabel } from "../period";
import type { ClosingLine, ClosingRecord } from "../queries";
import { MyClosingSheet } from "./MyClosingSheet";

/** A única linha que a profissional enxerga de um fechamento (o servidor já filtra por ela). */
export const hersOf = (c: ClosingRecord): ClosingLine | undefined => c.lines[0];

/** "Recebido"/"A receber" para quem recebe; no aluguel (ela paga o salão) "Pago"/"A pagar". */
export function lineStatus(l: Pick<ClosingLine, "status" | "direction">): { text: string; paid: boolean } {
  const paid = l.status === "paid";
  if (l.direction === "receive") return { text: paid ? "Pago" : "A pagar", paid };
  return { text: paid ? "Recebido" : "A receber", paid };
}

const chip = "shrink-0 rounded-full px-2.5 py-1 text-xs font-bold";

/**
 * Fechamentos dela em Meus números (prancha 3a e 4c): uma linha por período com situação; tocar abre o relatório.
 * Celular: lista; desktop: colunas Período, Atend., Total, Situação e o atalho do recibo.
 * `initialId` (`?fechamento=` do aviso) abre direto a folha daquele fechamento, mesmo fora da lista (`extra`).
 */
export function MyClosings({
  closings,
  today,
  initialId = null,
  extra = null,
}: {
  closings: ClosingRecord[];
  today: string;
  initialId?: string | null;
  /** O fechamento pedido por `?fechamento=` quando ele é mais antigo que os da lista: abre a folha, não entra na lista */
  extra?: ClosingRecord | null;
}) {
  const known = (id: string | null) => id != null && (closings.some((c) => c.id === id) || extra?.id === id);
  const [openId, setOpenId] = useState<string | null>(known(initialId) ? initialId : null);
  if (closings.length === 0) return null;
  const opened = closings.find((c) => c.id === openId) ?? (extra?.id === openId ? extra : null);

  return (
    <section aria-labelledby="meus-fechamentos" className="grid gap-2">
      <h2 id="meus-fechamentos" className="px-1 text-base font-bold">
        Fechamentos
      </h2>
      <div className="glass rounded-[1.75rem] px-3 py-2 md:px-5">
        <div
          aria-hidden="true"
          className="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,0.6fr)_minmax(0,0.8fr)_minmax(0,1.3fr)] gap-3 px-2 py-2 text-xs font-bold uppercase tracking-wide text-muted md:grid md:pr-20"
        >
          <span>Período</span>
          <span className="text-right">Atend.</span>
          <span className="text-right">Total</span>
          <span>Situação</span>
        </div>
        <ul className="divide-y divide-line">
          {closings.map((c) => {
            const l = hersOf(c);
            if (!l) return null;
            const st = lineStatus(l);
            const paidDay = l.paidAt ? todayStr(new Date(l.paidAt)) : null;
            const sub = st.paid
              ? `${l.appointments} atend. · ${METHOD_LABEL[(l.paidMethod ?? "other") as PayMethod]}${paidDay ? ` em ${dm(paidDay)}` : ""}`
              : `${l.appointments} atend.`;
            return (
              <li key={c.id} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setOpenId(c.id)}
                  className="grid min-h-14 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-2 py-2 text-left md:grid-cols-[minmax(0,1.3fr)_minmax(0,0.6fr)_minmax(0,0.8fr)_minmax(0,1.3fr)]"
                >
                  <span className="row-span-2 grid min-w-0 md:col-start-1 md:row-span-1 md:row-start-1">
                    <b>{periodLabel(c.period, today)}</b>
                    <span className="text-sm font-semibold text-muted md:hidden">{sub}</span>
                  </span>
                  <span className="hidden text-right font-semibold tabular-nums md:col-start-2 md:row-start-1 md:block">
                    {l.appointments}
                  </span>
                  <b
                    className={`text-right tabular-nums md:col-start-3 md:row-start-1 ${l.direction === "receive" ? "text-wait" : ""}`}
                  >
                    {money(l.totalCents)}
                  </b>
                  <span
                    className={`${chip} justify-self-end md:col-start-4 md:row-start-1 md:justify-self-start ${st.paid ? "bg-ok-bg text-ok" : "bg-wait-bg text-wait"}`}
                  >
                    {st.text}
                    {st.paid && paidDay ? <span className="hidden md:inline"> {dm(paidDay)}</span> : null}
                  </span>
                </button>
                {st.paid ? (
                  <a
                    href={`/fechamentos/${c.id}/recibo/${l.professionalId}`}
                    target="_blank"
                    rel="noopener"
                    className="hidden min-h-11 w-16 items-center justify-center text-sm font-bold text-primary-text md:flex"
                  >
                    Recibo
                  </a>
                ) : (
                  <span className="hidden w-16 md:block" />
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <MyClosingSheet
        closing={opened}
        today={today}
        open={opened != null}
        onOpenChange={(o) => {
          if (!o) setOpenId(null);
        }}
      />
    </section>
  );
}
