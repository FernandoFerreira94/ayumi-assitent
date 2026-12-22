"use client";

import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ProClientsBlock } from "./ProClientsBlock";
import { delta, rowMoney } from "./overview";
import { payoutLine } from "./payout";
import {
  Dot,
  RoleBadge,
  bondLine,
  brlShort,
  day,
  hoursSummary,
  type EditSection,
  type TeamMember,
} from "./ProfessionalSheet";
import { TeamChart } from "./TeamChart";
import { MONEY_TONE, NowLine, Occupancy, badgeOf, bondText } from "./TeamRow";

const card = "rounded-2xl border border-line bg-surface p-3";
const label = "text-xs font-bold uppercase tracking-wide text-muted";
const BIG_LABEL = { pay: "A pagar", receive: "A receber", received: "Recebido" } as const;

/** Uma linha do cadastro: o que está salvo e o "Editar" que abre a folha naquela seção. */
function Section({
  icon,
  title,
  value,
  action = "Editar",
  onClick,
}: {
  icon: IconName;
  title: string;
  value: string;
  action?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${action} ${title}`}
      className={`${card} flex min-h-14 items-center gap-3 text-left`}
    >
      <Icon name={icon} size={18} className="shrink-0 text-primary-text" />
      <span className="min-w-0 flex-1">
        <b className="block text-sm">{title}</b>
        <span className="block truncate text-xs font-semibold text-muted">{value}</span>
      </span>
      <span className="text-sm font-bold text-primary-text">{action}</span>
    </button>
  );
}

/**
 * Perfil de quem atende: números do mês, 6 meses contra a média e o cadastro. A gerente vê o mesmo sem nenhum R$
 * (o servidor nem manda os valores para ela).
 */
export function TeamProfile({
  t,
  viewer,
  commissionEnabled,
  teamMonths,
  chartLabels,
  monthLabel,
  onEdit,
  onDeactivate,
  onChanged,
  onBook,
}: {
  t: TeamMember;
  viewer: "owner" | "admin";
  commissionEnabled: boolean;
  teamMonths: number[];
  chartLabels: string[];
  monthLabel: string;
  onEdit: (section: EditSection) => void;
  onDeactivate: () => void;
  /** Recarrega a tela depois do pedido de clientes */
  onChanged: () => void;
  /** Só no desktop: agenda já com quem está no perfil */
  onBook?: () => void;
}) {
  const first = t.name.split(" ")[0]!;
  const o = t.overview;
  const money = viewer === "owner" ? rowMoney(t, commissionEnabled) : null;
  const isOwnerRow = t.role === "owner";
  const change = o ? delta(o.done, o.donePrev) : null;
  const color = `var(--svc-${t.color ?? "lav"})`;
  const access = t.active && t.access === null;
  const showRole = viewer === "owner" && !isOwnerRow && t.userId != null && t.role != null;
  const showTerms = viewer === "owner" && !isOwnerRow && t.terms != null;
  return (
    <section aria-label={`Perfil de ${t.name}`} className="@container grid content-start gap-3">
      <header className="flex items-center gap-3">
        <Dot name={t.name} color={t.color} photoUrl={t.photoUrl} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-xl font-bold">{t.name}</h2>
            <RoleBadge role={badgeOf(t)} />
          </div>
          <p className="text-sm font-semibold text-muted">
            {viewer === "owner" ? bondText(t, viewer) : null}
            {viewer === "owner" && o?.position ? " · " : null}
            {o?.position ? `${o.position}º em atendimentos no mês` : null}
          </p>
          <NowLine t={t} />
        </div>
        {onBook && t.active ? (
          <button
            type="button"
            onClick={onBook}
            className="min-h-11 shrink-0 rounded-full bg-soft px-4 text-sm font-bold text-primary-text"
          >
            Agendar
          </button>
        ) : null}
      </header>

      {money ? (
        <div className={card}>
          <p className={label}>
            {BIG_LABEL[money.kind]} em {monthLabel}
          </p>
          <p className={`text-3xl font-bold tabular-nums ${MONEY_TONE[money.kind]}`}>{brlShort(money.cents)}</p>
        </div>
      ) : null}

      {o ? (
        <div className="grid grid-cols-2 gap-2 @lg:grid-flow-col @lg:auto-cols-fr @lg:grid-cols-none">
          <div className={card}>
            <p className={label}>Atendimentos</p>
            <p className="text-xl font-bold tabular-nums">{o.done}</p>
            <p className={`text-xs font-bold ${change == null ? "text-muted" : change >= 0 ? "text-ok" : "text-fail"}`}>
              {change == null ? "novo" : `${change >= 0 ? "▲" : "▼"} ${Math.abs(change)}%`}
            </p>
          </div>
          {money && money.kind !== "received" && t.month && t.month.receivedCents != null ? (
            <div className={card}>
              <p className={label}>Recebido</p>
              <p className="text-xl font-bold tabular-nums">{brlShort(t.month.receivedCents)}</p>
            </div>
          ) : null}
          <div className={card}>
            <p className={label}>Ocupação</p>
            <p className="text-xl font-bold tabular-nums">{o.occupancyPct == null ? "—" : `${o.occupancyPct}%`}</p>
            <span className="mt-1.5 flex">
              <Occupancy pct={o.occupancyPct ?? 0} color={t.color} />
            </span>
          </div>
        </div>
      ) : null}

      {o ? (
        <div className={card}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold">Atendimentos nos últimos 6 meses</h3>
            <Link href="/gestao" className="flex min-h-11 shrink-0 items-center text-xs font-bold text-primary-text">
              Ver na Gestão ›
            </Link>
          </div>
          <p className="flex gap-3 pb-1 text-xs font-bold text-muted">
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2 rounded-full" style={{ background: color }} />
              {first}
            </span>
            <span>┅ média da equipe</span>
          </p>
          <TeamChart values={o.months} average={teamMonths} color={color} labels={chartLabels} />
        </div>
      ) : null}

      {t.clients ? <ProClientsBlock professionalId={t.id} clients={t.clients} onChanged={onChanged} /> : null}

      <h3 className={`${label} pt-1`}>Cadastro</h3>
      <div className="grid gap-2 @lg:grid-cols-2">
        <Section icon="pencil" title="Nome e cor" value={t.name} onClick={() => onEdit("name")} />
        <Section icon="clock" title="Horários" value={hoursSummary(t.hours)} onClick={() => onEdit("hours")} />
        {access ? (
          <Section
            icon="link"
            title="Acesso ao app"
            value={
              t.invitedUntil
                ? t.inviteLocked
                  ? "Convite travado: reenvie ou cancele"
                  : `Convite pendente até ${day(t.invitedUntil)}`
                : "Ainda sem acesso"
            }
            action="Convidar"
            onClick={() => onEdit("role")}
          />
        ) : showRole ? (
          <Section
            icon="shield"
            title="Papel"
            value={`${t.role === "admin" ? "Gerente" : t.role === "reception" ? "Recepção" : "Profissional"} · entra no app`}
            onClick={() => onEdit("role")}
          />
        ) : null}
        {showTerms ? (
          <>
            <Section icon="percent" title="Vínculo" value={bondLine(t.terms!)} onClick={() => onEdit("terms")} />
            <Section icon="coins" title="Como recebe" value={payoutLine(t.payout)} onClick={() => onEdit("payout")} />
          </>
        ) : null}
      </div>
      {!isOwnerRow ? (
        <button
          type="button"
          onClick={onDeactivate}
          className={`min-h-11 rounded-full font-bold ${t.active ? "text-fail" : "bg-soft text-primary-text"}`}
        >
          {t.active ? "Desativar" : "Reativar"} {first}
        </button>
      ) : null}
    </section>
  );
}
