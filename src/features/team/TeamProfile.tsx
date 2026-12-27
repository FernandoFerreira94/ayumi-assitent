"use client";

import { lazy } from "react";
import { SettingsGroup } from "@/features/settings/SettingsList";
import { Icon, IconTile, type IconName, type Tint } from "@/components/ui/Icon";
import { useGlass } from "@/features/glass/useGlass";
import { SERVICE_COLORS, isServiceColor } from "@/features/services/catalog";
import { delta, hasTrend, hoursLine, rowMoney, showMonth, teamLine } from "./overview";
import { payoutLine } from "./payout";
import { ProfileActions } from "./ProfileActions";
import { Dot, RoleBadge, bondLine, brlShort, day, type EditSection, type TeamMember } from "./ProfessionalSheet";
import { TeamChart } from "./TeamChart";
import { MONEY_TONE, NowLine, Occupancy, badgeOf, bondText } from "./TeamRow";
import { Reserva } from "@/components/ui/Reserva";

const GlassInvite = lazy(() => import("./ProfileGlass").then((m) => ({ default: m.GlassInvite })));
const GlassRetrato = lazy(() => import("./ProfileGlass").then((m) => ({ default: m.GlassRetrato })));
const GlassMoney = lazy(() => import("./ProfileGlass").then((m) => ({ default: m.GlassMoney })));
const GlassOccupancy = lazy(() => import("./ProfileGlass").then((m) => ({ default: m.GlassOccupancy })));

/** Manchas atrás do topo: dão cor à ficha e, no vidro, o que refratar. */
const BLOBS = ["-left-5 top-52 size-24", "-right-5 top-44 size-28", "right-28 top-60 size-16"];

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
  const glass = useGlass();
  const o = t.overview;
  const money = viewer === "owner" ? rowMoney(t, commissionEnabled) : null;
  const isOwnerRow = t.role === "owner";
  const change = o ? delta(o.done, o.donePrev) : null;
  const badge = badgeOf(t);
  const tone = isServiceColor(t.color) ? t.color : "lav";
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
  const acoes = <ProfileActions t={t} activeCount={activeCount} onBook={onBook} onDeactivate={onDeactivate} />;
  const fundo = `linear-gradient(160deg, color-mix(in srgb, var(--svc-${tone}) 32%, var(--surface)), var(--svc-${tone}-soft) 55%, var(--surface))`;
  const cores = BLOBS.map((place, i) => (
    <span
      key={place}
      className={`absolute rounded-full opacity-45 ${place}`}
      style={{ background: i === 2 ? "var(--primary)" : `var(--svc-${tone})` }}
    />
  ));
  const capa = (
    <div className="relative rounded-3xl p-4" style={{ background: fundo }}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
        {cores}
      </div>
      <header className="relative flex flex-col items-center gap-1 text-center">
        <span className="rounded-full p-1" style={{ background: `var(--svc-${tone})` }}>
          <span className="flex rounded-full bg-surface">
            <Dot name={t.name} color={t.color} photoUrl={t.photoUrl} size="xl" />
          </span>
        </span>
        <h2 className="mt-1 w-full truncate text-2xl font-bold">{t.name}</h2>
        {badge === "admin" || badge === "reception" ? <RoleBadge role={badge} /> : null}
        {viewer === "owner" ? <p className="w-full truncate text-sm font-semibold text-muted">{bond}</p> : null}
        {o?.now.kind === "invite" && t.active ? null : (
          <div className="flex max-w-full rounded-full bg-surface/85 px-3 py-1">
            <NowLine t={t} />
          </div>
        )}
      </header>
      {glass ? null : <div className="relative mt-4">{acoes}</div>}
    </div>
  );
  return (
    <section aria-label={`Perfil de ${t.name}`} className="grid min-w-0 grid-cols-1 content-start gap-3 overflow-x-clip">
      {glass ? (
        <>
          <Reserva fallback={<div className="h-68 rounded-3xl bg-soft" />} failed={capa}>
            <GlassRetrato t={t} tone={tone} fundo={fundo} cores={cores} bond={viewer === "owner" ? bond : null} />
          </Reserva>
          {acoes}
        </>
      ) : (
        capa
      )}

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
          {glass ? (
            <Reserva fallback={null}>
              <GlassInvite label={t.invitedUntil ? "Reenviar convite" : "Convidar"} onClick={() => onEdit("role")} />
            </Reserva>
          ) : (
            <button
              type="button"
              onClick={() => onEdit("role")}
              className="min-h-11 shrink-0 rounded-full bg-surface px-4 text-sm font-bold text-primary-text"
            >
              {t.invitedUntil ? "Reenviar convite" : "Convidar"}
            </button>
          )}
        </div>
      ) : null}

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
                <p className={`-mt-2 text-4xl font-bold tabular-nums ${MONEY_TONE[money.kind]}`}>
                  {glass ? (
                    <Reserva fallback={brlShort(money.cents)}>
                      <GlassMoney cents={money.cents} />
                    </Reserva>
                  ) : (
                    brlShort(money.cents)
                  )}
                </p>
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
                {o.occupancyPct != null && !glass ? (
                  <div className="flex flex-col-reverse text-right">
                    <dt className="text-xs font-semibold text-muted">ocupação</dt>
                    <dd className="text-xl font-bold tabular-nums">{o.occupancyPct}%</dd>
                  </div>
                ) : null}
              </dl>
              {o.occupancyPct == null ? null : glass ? (
                <Reserva fallback={null}>
                  <GlassOccupancy pct={o.occupancyPct} color="bg-primary" />
                </Reserva>
              ) : (
                <span className="flex">
                  <Occupancy pct={o.occupancyPct} color={t.color} />
                </span>
              )}
              {hasTrend(o.months) ? (
                <div className="border-t border-line pt-3">
                  <TeamChart values={o.months} color={`var(--svc-${tone})`} labels={chartLabels} />
                </div>
              ) : null}
            </>
          ) : null}
          {compare ? <p className="text-xs font-semibold text-muted">{compare}</p> : null}
        </div>
      ) : null}

      <div>
        <SettingsGroup title="Cadastro">
          <Line
            icon="pencil"
            tint="lavender"
            title="Nome e cor"
            value={colorName ? `${t.name} · ${colorName}` : t.name}
            onClick={() => onEdit("name")}
          />
          <Line icon="clock" tint="blue" title="Horários" value={hoursLine(t.hours)} onClick={() => onEdit("hours")} />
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
        </SettingsGroup>
        {showTerms ? (
          <SettingsGroup title="Dinheiro">
            <Line icon="percent" tint="orange" title="Vínculo" value={bondLine(t.terms!)} onClick={() => onEdit("terms")} />
            <Line icon="coins" tint="teal" title="Como recebe" value={payoutLine(t.payout)} onClick={() => onEdit("payout")} />
          </SettingsGroup>
        ) : null}
        {showRole ? (
          <SettingsGroup title="Acesso">
          <Line
            icon="shield"
            tint="green"
            title="Papel"
            value={t.role === "admin" ? "Gerente" : t.role === "reception" ? "Recepção" : "Profissional"}
            onClick={() => onEdit("role")}
          />
          </SettingsGroup>
        ) : null}
      </div>
    </section>
  );
}
