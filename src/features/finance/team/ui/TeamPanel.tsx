import Link from "next/link";
import { BotaoLink } from "@/components/ui/Botao";
import type { ReactNode } from "react";
import { monthRange } from "@/features/finance/period";
import { appointmentsHref } from "@/features/management/ui/ProSheet";
import { Dot } from "@/features/team/Dot";
import { formatBRL } from "@/lib/dates";
import type { TeamFinanceView, TeamPro } from "../core";
import { bondLabel, card, change, h2, proName, solidColor } from "./shared";
import { WeeklyBars } from "./WeeklyBars";

type Props = { view: TeamFinanceView; pro: TeamPro | null };

function Box({ label, value, hint, cents }: { label: string; value: string; hint?: ReactNode; cents?: number }) {
  return (
    <div className="min-w-0 rounded-2xl bg-soft/60 px-3 py-2">
      <dt className="text-xs font-bold text-muted">{label}</dt>
      <dd className={`text-lg font-bold tabular-nums ${(cents ?? 0) < 0 ? "text-fail" : ""}`}>{value}</dd>
      {hint ? <dd className="text-xs font-semibold text-muted">{hint}</dd> : null}
    </div>
  );
}

/** Número grande do mês, a divisão estabelecimento × equipe e os três números de apoio. */
export function TeamHero({ view, pro }: Props) {
  const data = pro ?? view.total;
  const received = data.receivedCents;
  const { salonCents, shareCents, ticketCents } = data;
  const delta = change(received, data.prevReceivedCents, view.ym);
  const split = Math.max(0, salonCents ?? 0) + Math.max(0, shareCents ?? 0);
  const pctOf = (cents: number) => (received ? `${Math.round((cents * 100) / received)}% do faturado` : null);
  const ticketHint = () => {
    if (pro) return view.total.ticketCents === null ? null : `equipe: ${formatBRL(view.total.ticketCents)}`;
    const { prevTicketCents } = view.total;
    if (ticketCents === null || prevTicketCents === null || ticketCents === prevTicketCents) return null;
    return `${ticketCents > prevTicketCents ? "▲" : "▼"} ${formatBRL(Math.abs(ticketCents - prevTicketCents))}`;
  };

  return (
    <section aria-label={pro ? `Faturado de ${proName(pro)}` : "Faturado da equipe"} className={card}>
      {pro ? (
        <div className="flex items-center gap-3">
          <Dot name={proName(pro)} color={pro.color} />
          <p className="min-w-0 flex-1">
            <span className="block truncate text-lg font-bold">{proName(pro)}</span>
            <span className="block text-xs font-semibold text-muted">
              {bondLabel(pro)} · {pro.sharePct}% do faturado do mês
            </span>
          </p>
        </div>
      ) : null}
      <div>
        <p className={h2}>{pro ? `Faturou em ${view.label}` : `Faturado pela equipe em ${view.label}`}</p>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-3xl font-bold tabular-nums">{formatBRL(received)}</span>
          {delta ? <span className={`text-sm font-bold ${delta.tone}`}>{delta.text}</span> : null}
        </p>
        <p className="text-xs font-semibold text-muted">recebido dos atendimentos concluídos</p>
      </div>
      {split > 0 && shareCents !== null ? (
        <div aria-hidden="true" className="flex h-3 overflow-hidden rounded-full bg-soft">
          <span className="bg-primary" style={{ width: `${(Math.max(0, salonCents ?? 0) * 100) / split}%` }} />
          <span
            style={{
              width: `${(Math.max(0, shareCents) * 100) / split}%`,
              background: pro ? `color-mix(in srgb, ${solidColor(pro.color)} 40%, transparent)` : "var(--svc-rosa)",
            }}
          />
        </div>
      ) : null}
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {salonCents !== null ? (
          <Box label="Fica para o estabelecimento" value={formatBRL(salonCents)} hint={pctOf(salonCents)} />
        ) : null}
        {shareCents !== null ? (
          <Box
            label={pro ? "Parte dela" : "Parte da equipe"}
            value={formatBRL(shareCents)}
            cents={shareCents}
            hint={pro?.bond === "rent" ? "faturado menos o aluguel" : "pagar em Pagamentos"}
          />
        ) : null}
        <Box label="Ticket médio" value={ticketCents === null ? "—" : formatBRL(ticketCents)} hint={ticketHint()} />
      </dl>
      {!view.commissionEnabled ? (
        <Link href="/equipe?regras=1" className="flex min-h-11 items-center text-sm font-bold text-primary-text">
          Ligue a comissão em Regras da equipe para ver quanto fica para o estabelecimento
        </Link>
      ) : null}
    </section>
  );
}

/** Gráfico por semana, serviços e os atalhos para as telas vizinhas. */
export function TeamDetails({ view, pro }: Props) {
  const services = (pro ?? view.total).topServices;
  const max = Math.max(1, ...services.map((s) => s.cents));
  const [from, to] = monthRange(view.ym).dates;
  const link =
    "btn-glass flex min-h-12 flex-1 items-center justify-center rounded-full px-4 text-center font-bold sm:flex-none";

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className={card}>
          <h2 className={h2}>Faturado por semana</h2>
          <WeeklyBars view={view} pro={pro} />
        </section>
        <section className={card}>
          <h2 className={h2}>{pro ? "Serviços que ela mais faz" : "Serviços que mais rendem"}</h2>
          {services.length === 0 ? (
            <p className="text-sm font-semibold text-muted">Nenhum atendimento concluído nesse mês.</p>
          ) : (
            <ul className="grid gap-3">
              {services.map((s) => (
                <li key={s.name}>
                  <p className="flex justify-between gap-2 font-bold">
                    <span className="truncate">{s.name}</span>
                    <span className="tabular-nums">{formatBRL(s.cents)}</span>
                  </p>
                  <p className="text-xs font-semibold text-muted">
                    {s.count} {s.count === 1 ? "atendimento" : "atendimentos"}
                  </p>
                  <span aria-hidden="true" className="mt-1 block h-1.5 overflow-hidden rounded-full bg-soft">
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: `${(s.cents * 100) / max}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {pro ? (
        <div className="flex flex-wrap justify-end gap-2">
          <BotaoLink href={appointmentsHref(pro.professionalId, { from, to })} className={link}>
            {pro.isOwner ? "Ver meus atendimentos" : "Ver atendimentos dela"}
          </BotaoLink>
          <BotaoLink href="/gestao" className={link}>
            Ver na Gestão
          </BotaoLink>
        </div>
      ) : (
        <p className="flex flex-wrap justify-end gap-x-4 text-sm font-bold text-primary-text">
          <Link href="/gestao" className="flex min-h-11 items-center">
            Ocupação e faltas na Gestão →
          </Link>
          <Link href="/pagamentos?aba=equipe" className="flex min-h-11 items-center">
            Pagar a equipe em Pagamentos →
          </Link>
        </p>
      )}
    </div>
  );
}
