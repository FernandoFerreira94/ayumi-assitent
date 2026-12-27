import { Tubo } from "@/components/ui/Tubo";
import { nowLabel, rowMoney, type NowStatus, type RowMoney } from "./overview";
import { Dot, RoleBadge, bondLine, brlShort, day, type TeamMember } from "./ProfessionalSheet";

const NOW_TONE: Record<NowStatus["kind"], string> = {
  busy: "text-ok",
  free: "text-primary-text",
  off: "text-muted",
  invite: "text-wait",
  inactive: "text-muted",
};

export const MONEY_LABEL: Record<RowMoney["kind"], string> = {
  pay: "a pagar",
  receive: "a receber",
  received: "recebido",
};
export const MONEY_TONE: Record<RowMoney["kind"], string> = {
  pay: "text-primary-text",
  receive: "text-ok",
  received: "text-fg",
};

/** Selo: o papel do login; sem login, convite pendente ou profissional. */
export const badgeOf = (t: TeamMember) =>
  t.role ?? (t.invitedUntil ? (t.inviteLocked ? "locked" : "pending") : "professional");

/** O vínculo em uma linha (só a dona sabe qual é) e o convite em aberto (na lista curta, fica só no perfil). */
export function bondText(t: TeamMember, viewer: "owner" | "admin", short = false): string {
  const base =
    t.role === "owner"
      ? viewer === "owner"
        ? "Você · atende"
        : "Responsável · atende"
      : t.role === "reception"
        ? "recepção · atende"
        : t.terms
          ? bondLine(t.terms, short)
          : "atende";
  return !short && !t.access && t.invitedUntil ? `${base} · convite até ${day(t.invitedUntil)}` : base;
}

/** Como a pessoa está agora, com a bolinha na cor do estado. */
export function NowLine({ t, short = false }: { t: TeamMember; short?: boolean }) {
  const now: NowStatus | undefined = t.active ? t.overview?.now : { kind: "inactive" };
  if (!now) return null;
  return (
    <span className={`flex min-w-0 items-center gap-1.5 text-xs font-bold ${NOW_TONE[now.kind]}`}>
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-current" />
      <span className="truncate">{nowLabel(now, short)}</span>
    </span>
  );
}

export function Occupancy({ pct, color }: { pct: number; color: string | null }) {
  return (
    <span aria-hidden="true" className="block flex-1">
      <Tubo
        fino
        label="Ocupação"
        now={pct}
        max={100}
        pct={pct}
        color={`var(--svc-${color ?? "lav"})`}
        roxo={false}
        className="h-1.5 overflow-hidden rounded-full bg-soft"
      />
    </span>
  );
}

/** Linha da lista: quem é, como está agora e o mês (valor, atendimentos e ocupação). */
export function TeamRow({
  t,
  viewer,
  commissionEnabled,
  selected,
  onSelect,
}: {
  t: TeamMember;
  viewer: "owner" | "admin";
  commissionEnabled: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const money = viewer === "owner" ? rowMoney(t, commissionEnabled) : null;
  const badge = badgeOf(t);
  const o = t.overview;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected || undefined}
      className={`flex min-h-16 w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors ${
        selected ? "bg-surface ring-2 ring-primary" : "hover:bg-soft/50"
      } ${t.active ? "" : "opacity-55"}`}
    >
      <Dot name={t.name} color={t.color} photoUrl={t.photoUrl} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <b className="truncate">{t.name}</b>
          {badge === "admin" || badge === "reception" || badge === "pending" || badge === "locked" ? <RoleBadge role={badge} /> : null}
        </span>
        {viewer === "owner" ? (
          <span className="block truncate text-xs font-semibold text-muted">{bondText(t, viewer, true)}</span>
        ) : null}
        <NowLine t={t} short />
      </span>
      {money || o ? (
        <span className="w-28 shrink-0 text-right">
          {money ? <b className={`block tabular-nums ${MONEY_TONE[money.kind]}`}>{brlShort(money.cents)}</b> : null}
          {o ? (
            <>
              <span className="block truncate text-[11px] font-bold text-muted">
                {money ? `${MONEY_LABEL[money.kind]} · ` : ""}
                {o.done} atend.
              </span>
              {o.occupancyPct != null ? (
                <span className="mt-1 flex items-center gap-1.5">
                  <Occupancy pct={o.occupancyPct} color={t.color} />
                  <span className="text-[11px] font-bold text-muted">{o.occupancyPct}%</span>
                </span>
              ) : null}
            </>
          ) : null}
        </span>
      ) : null}
    </button>
  );
}
