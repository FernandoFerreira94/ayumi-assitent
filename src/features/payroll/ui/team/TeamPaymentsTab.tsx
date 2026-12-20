"use client";

import { useState } from "react";
import { Dot } from "@/features/team/Dot";
import { todayStr } from "@/lib/dates";
import { METHOD_LABEL, dm, money, type PayMethod } from "../../format";
import { periodLabel } from "../../period";
import { BOND_SHORT, chipOf, type ChipTone, type TeamLine, type TeamPaymentsView, type TeamRow } from "../../team-view";
import { PaySheet } from "../PaySheet";
import { PayrollSheet } from "../PayrollSheet";
import { PayTeamSheet } from "./PayTeamSheet";

const CHIP: Record<ChipTone, string> = {
  due: "bg-wait-bg text-wait",
  open: "bg-soft text-primary-text",
  receive: "border border-line bg-surface text-primary-text",
};
const chip = "inline-block rounded-full px-2.5 py-0.5 text-xs font-bold";
const card = "glass rounded-[1.75rem] px-4 py-3 md:px-5";

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** Chave da folha aberta: a linha fechada, ou o período em aberto da profissional. */
const keyOf = (r: TeamRow) => (r.lineId ? `line:${r.lineId}` : `open:${r.professionalId}`);

/** Aba Equipe de Pagamentos (só a dona): quanto pagar, quem vence e o que já foi pago no mês. */
export function TeamPaymentsTab({ view }: { view: TeamPaymentsView }) {
  const { today, rows, paidThisMonth, history, payouts } = view;
  const [selected, setSelected] = useState<string | null>(null);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const month = MONTHS[+today.slice(5, 7) - 1]!;

  // A linha vem sempre das listas atuais: depois de pagar ou desfazer, o refresh traz a situação nova
  const lines = [...rows.flatMap((r) => (r.closed ? [r.closed] : [])), ...paidThisMonth, ...history];
  const paying = lines.find((l) => l.id === payingId) ?? null;
  const row = rows.find((r) => keyOf(r) === selected) ?? null;
  // Fechou agora: a linha nova só chega com o refresh, e a folha espera em vez de fechar
  const waiting = !row && selected?.startsWith("line:") === true;
  const pay = (l: TeamLine) => {
    setSelected(null);
    setHistoryOpen(false);
    setPayingId(l.id);
  };

  const paidCents = paidThisMonth.filter((l) => l.direction === "pay").reduce((s, l) => s + l.totalCents, 0);
  const receiveCents = rows.filter((r) => r.direction === "receive").reduce((s, r) => s + r.totalCents, 0);
  const due = `${view.dueThisWeek} ${view.dueThisWeek === 1 ? "vence" : "vencem"} esta semana · ${view.openCount} em aberto`;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <section
        aria-label="Resumo da equipe"
        className={`${card} py-4 lg:grid lg:grid-cols-[1.5fr_1fr_1fr] lg:items-end lg:gap-5`}
      >
        <div>
          <p className="text-sm font-bold uppercase tracking-wide text-muted">A pagar à equipe</p>
          <p className="text-[2.6rem] font-bold leading-tight tabular-nums text-ok">{money(view.totalPayCents)}</p>
          <p className="text-sm font-semibold text-muted">{due}</p>
        </div>
        <div className="hidden lg:block">
          <p className="text-base font-semibold text-muted">Pago em {month}</p>
          <p className="text-xl font-bold tabular-nums">{money(paidCents)}</p>
        </div>
        <div className="hidden lg:block">
          <p className="text-base font-semibold text-muted">Aluguel a receber</p>
          <p className="text-xl font-bold tabular-nums">{money(receiveCents)}</p>
        </div>
      </section>

      <section aria-labelledby="proximos-pagamentos" className="grid gap-1">
        <div className="flex items-center justify-between gap-3 px-1">
          <h2 id="proximos-pagamentos" className="text-base font-bold">
            Próximos pagamentos
          </h2>
          {history.length ? (
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="min-h-11 px-2 text-sm font-bold text-primary-text"
            >
              Histórico
            </button>
          ) : null}
        </div>
        {rows.length === 0 ? (
          <p className={`${card} text-sm font-semibold text-muted`}>Nada a pagar agora.</p>
        ) : (
          <ul aria-labelledby="proximos-pagamentos" className={`${card} divide-y divide-line`}>
            {rows.map((r) => {
              const c = chipOf(r, today);
              return (
                <li key={keyOf(r)}>
                  <PersonButton
                    name={r.name}
                    sub={`${BOND_SHORT[r.bond]} · ${r.periodLabel}`}
                    value={money(r.totalCents)}
                    badge={<span className={`${chip} ${CHIP[c.tone]}`}>{c.text}</span>}
                    onClick={() => setSelected(keyOf(r))}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {paidThisMonth.length ? (
        <section aria-labelledby="pagos-do-mes" className="grid gap-1">
          <h2 id="pagos-do-mes" className="px-1 text-base font-bold">
            Pagos em {month}
          </h2>
          <LineList labelledBy="pagos-do-mes" lines={paidThisMonth} today={today} onPick={pay} />
        </section>
      ) : null}

      <PayTeamSheet
        row={row}
        payout={row ? payouts[row.professionalId] : undefined}
        today={today}
        waiting={waiting}
        open={row != null || waiting}
        onClose={() => setSelected(null)}
        onClosed={(lineId) => setSelected(lineId ? `line:${lineId}` : null)}
        onPay={pay}
      />
      <PayrollSheet open={historyOpen} onOpenChange={setHistoryOpen} title="Histórico" description="Fechamentos da equipe.">
        <LineList label="Histórico de fechamentos" lines={history} today={today} onPick={pay} />
      </PayrollSheet>
      <PaySheet
        line={paying}
        payout={paying ? payouts[paying.professionalId] : undefined}
        reciboHref={
          paying?.status === "paid" ? `/fechamentos/${paying.closingId}/recibo/${paying.professionalId}` : undefined
        }
        open={paying != null}
        onOpenChange={(o) => {
          if (!o) setPayingId(null);
        }}
        today={today}
      />
    </div>
  );
}

/** Linhas de fechamentos já registrados (pagos do mês e histórico): tocar abre o pagamento. */
function LineList({
  lines,
  today,
  onPick,
  label,
  labelledBy,
}: {
  lines: TeamLine[];
  today: string;
  onPick: (l: TeamLine) => void;
  label?: string;
  labelledBy?: string;
}) {
  return (
    <ul aria-label={label} aria-labelledby={labelledBy} className={`${card} divide-y divide-line`}>
      {lines.map((l) => {
        const paid = l.status === "paid";
        const paidDay = l.paidAt ? todayStr(new Date(l.paidAt)) : null;
        const how = paid
          ? ` · ${METHOD_LABEL[(l.paidMethod ?? "other") as PayMethod]}${paidDay ? ` · ${dm(paidDay)}` : ""}`
          : "";
        const status = l.direction === "pay" ? (paid ? "Pago" : "A pagar") : paid ? "Recebido" : "A receber";
        return (
          <li key={l.id}>
            <PersonButton
              name={l.name}
              sub={`${periodLabel(l.period, today)}${how}`}
              value={money(l.totalCents)}
              badge={<span className={`${chip} ${paid ? "bg-ok-bg text-ok" : "bg-wait-bg text-wait"}`}>{status}</span>}
              onClick={() => onPick(l)}
            />
          </li>
        );
      })}
    </ul>
  );
}

function PersonButton({
  name,
  sub,
  value,
  badge,
  onClick,
}: {
  name: string;
  sub: string;
  value: string;
  badge: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
      <Dot name={name} color={null} />
      <span className="grid min-w-0 flex-1">
        <b className="truncate">{name}</b>
        <span className="truncate text-sm font-semibold text-muted">{sub}</span>
      </span>
      <span className="grid shrink-0 justify-items-end">
        <b className="tabular-nums">{value}</b>
        {badge}
      </span>
    </button>
  );
}
