"use client";

import { Icon, IconTile, type IconName, type Tint } from "@/components/ui/Icon";
import { SERVICE_COLORS, isServiceColor } from "@/features/services/catalog";
import { delta, hasTrend, hoursLine, rowMoney, showMonth, teamLine } from "./overview";
import { payoutLine } from "./payout";
import { ProfileActions } from "./ProfileActions";
import { Dot, RoleBadge, bondLine, brlShort, day, type EditSection, type TeamMember } from "./ProfessionalSheet";
import { TeamChart } from "./TeamChart";
import { MONEY_TONE, NowLine, badgeOf, bondText } from "./TeamRow";

const card = "rounded-2xl border border-line bg-surface";
const BIG_LABEL = { pay: "A pagar", receive: "A receber", received: "Recebido" } as const;


/** Uma linha do cadastro: o que está salvo; o toque abre a folha naquela parte. */
function Line({
  icon,
  tint,
  title,
  value,
  label = `Editar ${title}`,
  onClick,
}: {
  icon: IconName;
  tint: Tint;
  title: string;
  value: string;
  label?: string;
  onClick: () => void;
}) {
  return (
    <li className="min-w-0">
      <button type="button" onClick={onClick} aria-label={label} className="flex min-h-15 w-full items-center gap-3 px-3 py-2 text-left">
        <IconTile name={icon} tint={tint} />
        <span className="min-w-0 flex-1">
          <b className="block text-sm">{title}</b>
          <span className="block truncate text-xs font-semibold text-muted">{value}</span>
        </span>
        <Icon name="chevronRight" size={18} className="shrink-0 text-muted" />
      </button>
    </li>
  );
}

/**
 * Ficha de quem atende: quem é, o que dá para fazer, o mês em um cartão e o cadastro em lista. A gerente vê o mesmo
 * sem nenhum R$ (o servidor nem manda os valores para ela).
 */
export function TeamProfile({
  t,
  viewer,
  commissionEnabled,
  activeCount,
  teamMonths,
  chartLabels,
  monthLabel,
  onEdit,
  onDeactivate,
  onClients,
  onBook,
}: {
  t: TeamMember;
  viewer: "owner" | "admin";
  commissionEnabled: boolean;
  activeCount: number;
  teamMonths: number[];
  chartLabels: string[];
  monthLabel: string;
  onEdit: (section: EditSection) => void;
  onDeactivate: () => void;
  onClients: () => void;
  onBook: () => void;
}) {
  const o = t.overview;
  const money = viewer === "owner" ? rowMoney(t, commissionEnabled) : null;
  const isOwnerRow = t.role === "owner";
  const change = o ? delta(o.done, o.donePrev) : null;
  const badge = badgeOf(t);
  const access = t.active && t.access === null;
  const showRole = viewer === "owner" && !isOwnerRow && t.userId != null && t.role != null && !access;
  const showTerms = viewer === "owner" && !isOwnerRow && t.terms != null;
  const bond = isOwnerRow ? "Você · Responsável" : bondText({ ...t, invitedUntil: null }, viewer);
  const colorName = isServiceColor(t.color) ? SERVICE_COLORS[t.color] : null;
  const compare =
    o && t.active
      ? teamLine({ position: o.position, average: teamMonths.at(-1) ?? 0, activeCount })
      : null;
  const month = o && showMonth(o.done, money);
  return (
    <section aria-label={`Perfil de ${t.name}`} className="grid min-w-0 grid-cols-1 content-start gap-3">
      <header className="flex items-center gap-3">
        <Dot name={t.name} color={t.color} photoUrl={t.photoUrl} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-xl font-bold">{t.name}</h2>
            {badge === "admin" || badge === "reception" ? <RoleBadge role={badge} /> : null}
          </div>
          {viewer === "owner" ? <p className="truncate text-sm font-semibold text-muted">{bond}</p> : null}
          {o?.now.kind === "invite" && t.active ? null : <NowLine t={t} />}
        </div>
      </header>

      {access ? (
        <div className="flex items-center gap-3 rounded-2xl bg-wait-bg px-4 py-3">
          <p className="min-w-0 flex-1 text-sm font-semibold text-wait">
            <b className="block text-fg">{t.invitedUntil ? "Ainda não entrou no app" : "Ainda sem acesso ao app"}</b>
            {t.invitedUntil
              ? t.inviteLocked
                ? "Convite travado por códigos errados"
                : `Convite vale até ${day(t.invitedUntil)}`
              : null}
          </p>
          <button
            type="button"
            onClick={() => onEdit("role")}
            className="min-h-11 shrink-0 rounded-full bg-surface px-4 text-sm font-bold text-primary-text"
          >
            {t.invitedUntil ? "Reenviar convite" : "Convidar"}
          </button>
        </div>
      ) : null}

      <ProfileActions t={t} activeCount={activeCount} onBook={onBook} onDeactivate={onDeactivate} />

      {month || compare ? (
        <div className={`${card} grid gap-2 p-4`}>
          {month ? (
            <>
              <p className="text-sm font-semibold text-muted">
                {money ? BIG_LABEL[money.kind] : "Em"}
                {money ? " em " : " "}
                {monthLabel}
              </p>
              {money ? (
                <p className={`-mt-2 text-4xl font-bold tabular-nums ${MONEY_TONE[money.kind]}`}>{brlShort(money.cents)}</p>
              ) : null}
              <dl className="flex justify-between gap-2">
                <div className="flex flex-col-reverse">
                  <dt className="text-xs font-semibold text-muted">{o.done === 1 ? "atendimento" : "atendimentos"}</dt>
                  <dd className="text-xl font-bold tabular-nums">
                    {o.done}
                    {change == null ? null : (
                      <span className={`ml-1.5 text-xs ${change >= 0 ? "text-ok" : "text-fail"}`}>
                        {`${change >= 0 ? "▲" : "▼"} ${Math.abs(change)}%`}
                      </span>
                    )}
                  </dd>
                </div>
                {money && money.kind !== "received" && t.month && t.month.receivedCents != null ? (
                  <div className="flex flex-col-reverse">
                    <dt className="text-xs font-semibold text-muted">recebido</dt>
                    <dd className="text-xl font-bold tabular-nums">{brlShort(t.month.receivedCents)}</dd>
                  </div>
                ) : null}
                {o.occupancyPct != null ? (
                  <div className="flex flex-col-reverse text-right">
                    <dt className="text-xs font-semibold text-muted">ocupação</dt>
                    <dd className="text-xl font-bold tabular-nums">{o.occupancyPct}%</dd>
                  </div>
                ) : null}
              </dl>
              {hasTrend(o.months) ? (
                <div className="border-t border-line pt-3">
                  <TeamChart values={o.months} color={`var(--svc-${t.color ?? "lav"})`} labels={chartLabels} />
                </div>
              ) : null}
            </>
          ) : null}
          {compare ? <p className="text-xs font-semibold text-muted">{compare}</p> : null}
        </div>
      ) : null}

      <ul aria-label="Cadastro" className={`${card} divide-y divide-line`}>
        <Line
          icon="pencil"
          tint="lavender"
          title="Nome e cor"
          value={colorName ? `${t.name} · ${colorName}` : t.name}
          onClick={() => onEdit("name")}
        />
        <Line icon="clock" tint="blue" title="Horários" value={hoursLine(t.hours)} onClick={() => onEdit("hours")} />
        {showRole ? (
          <Line
            icon="shield"
            tint="green"
            title="Papel"
            value={t.role === "admin" ? "Gerente" : t.role === "reception" ? "Recepção" : "Profissional"}
            onClick={() => onEdit("role")}
          />
        ) : null}
        {showTerms ? (
          <>
            <Line icon="percent" tint="orange" title="Vínculo" value={bondLine(t.terms!)} onClick={() => onEdit("terms")} />
            <Line icon="coins" tint="teal" title="Como recebe" value={payoutLine(t.payout)} onClick={() => onEdit("payout")} />
          </>
        ) : null}
        {t.clients ? (
          <Line
            icon="user"
            tint="pink"
            title="Clientes"
            label="Abrir Clientes"
            value={`${t.clients.served} ${t.clients.served === 1 ? "atendido" : "atendidos"} · ${t.clients.imported} ${t.clients.imported === 1 ? "trazido" : "trazidos"} de fora`}
            onClick={onClients}
          />
        ) : null}
      </ul>
    </section>
  );
}
