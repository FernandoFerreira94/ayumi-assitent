import Link from "next/link";
import { Icon, type IconName, type Tint } from "@/components/ui/Icon";
import type { Bucket } from "../metrics";
import type { OverviewRow, SubscriptionEventRow } from "../types";
import { fmtPct, fmtShort, formatBRL } from "./format";
import { AdminBlock, AdminCount, adminRow, adminRows } from "./AdminBlock";
import { adminFigure } from "./styles";

const href = (tenantId: string) => `/admin/assinantes?salao=${encodeURIComponent(tenantId)}`;

function Card({
  id,
  title,
  icon,
  tint,
  count,
  children,
}: {
  id: string;
  title: string;
  icon: IconName;
  tint: Tint;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <AdminBlock id={id} title={title} icon={icon} tint={tint} aside={count ? <AdminCount n={count} /> : null}>
      {children}
    </AdminBlock>
  );
}

function Rows({
  items,
  empty,
}: {
  items: { id: string; name: string; right: string; sub?: string; alert?: boolean; strong?: boolean }[];
  empty: string;
}) {
  if (!items.length)
    return <p className="p-4 font-semibold text-muted">{empty}</p>;
  return (
    <ul className={adminRows}>
      {items.map((i) => (
        <li key={i.id}>
          <Link
            href={href(i.id)}
            className={`flex items-center justify-between gap-3 hover:bg-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${adminRow}`}
          >
            <span className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden="true"
                className={`grid size-9 shrink-0 place-content-center rounded-full text-sm font-bold ${i.alert ? "bg-fail-bg text-fail" : "bg-soft text-primary-text"}`}
              >
                {i.name.trim().charAt(0).toUpperCase()}
              </span>
              <span className="grid min-w-0">
                <span className="truncate font-bold">{i.name}</span>
                {i.sub ? (
                  <span className={`truncate text-xs font-semibold ${i.alert ? "text-fail" : "text-muted"}`}>{i.sub}</span>
                ) : null}
              </span>
            </span>
            <span
              className={`shrink-0 ${i.strong ? `${adminFigure} text-base` : "text-sm font-bold tabular-nums"} ${i.alert ? "text-fail" : i.strong ? "text-primary-text" : ""}`}
            >
              {i.right}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function DueSoonCard({ rows }: { rows: OverviewRow[] }) {
  return (
    <Card id="ov-due" title="Vencem em 7 dias" icon="calendar" tint="blue" count={rows.length}>
      <Rows
        empty="Nada vence nesta semana"
        items={rows.map((r) => ({
          id: r.tenantId,
          name: r.salonName,
          sub: `${fmtShort(r.nextDueAt)} · ${r.paymentMethod === "pix" ? "Pix" : "Cartão"}`,
          right: formatBRL(r.mrrCents),
          strong: true,
        }))}
      />
    </Card>
  );
}

export function OverdueCard({ buckets, rows }: { buckets: Bucket[]; rows: OverviewRow[] }) {
  return (
    <Card id="ov-late" title="Em atraso" icon="alert" tint="red" count={rows.length}>
      <dl className="grid grid-cols-3 gap-2 border-b border-line p-4">
        {buckets.map((b) => (
          <div key={b.label} className={`grid rounded-2xl px-3 py-2 ${b.count ? "bg-fail-bg" : "bg-bg"}`}>
            <dt className="text-xs font-bold text-muted">{b.label}</dt>
            <dd className={`${adminFigure} text-2xl leading-tight ${b.count ? "text-fail" : "text-fg"}`}>{b.count}</dd>
            <dd className="text-xs font-semibold text-muted tabular-nums">{formatBRL(b.mrrCents)}</dd>
          </div>
        ))}
      </dl>
      <Rows
        empty="Ninguém em atraso"
        items={rows.map((r) => ({
          id: r.tenantId,
          name: r.salonName,
          sub: `${r.daysPastDue} ${r.daysPastDue === 1 ? "dia" : "dias"} de atraso`,
          right: formatBRL(r.mrrCents),
          alert: true,
          strong: true,
        }))}
      />
    </Card>
  );
}

export function TrialsCard({
  rows,
  conversion,
}: {
  rows: OverviewRow[];
  conversion: { ended: number; converted: number; rate: number | null };
}) {
  return (
    <Card id="ov-trial" title="Testes acabando (3 dias)" icon="sparkles" tint="pink" count={rows.length}>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-soft px-4 py-3 text-sm font-semibold">
        <Icon name="arrowUp" size={16} className="text-primary-text" />
        Conversão do teste em 30 dias:
        {conversion.rate === null ? (
          <strong>sem dados</strong>
        ) : (
          <>
            <strong className={`${adminFigure} text-xl text-primary-text`}>{fmtPct(conversion.rate)}</strong>
            <span className="text-muted tabular-nums">
              ({conversion.converted} de {conversion.ended})
            </span>
          </>
        )}
      </p>
      <Rows
        empty="Nenhum teste acaba nestes dias"
        items={rows.map((r) => ({
          id: r.tenantId,
          name: r.salonName,
          sub: `${r.planName} · ${r.ownerName}`,
          right: fmtShort(r.trialEndsAt),
        }))}
      />
    </Card>
  );
}

export function CancellationsCard({ events }: { events: SubscriptionEventRow[] }) {
  return (
    <Card id="ov-cancel" title="Cancelamentos (30 dias)" icon="userX" tint="orange" count={events.length}>
      <Rows
        empty="Nenhum cancelamento"
        items={events.map((e) => ({
          id: e.tenantId,
          name: e.salonName,
          sub: e.cancelReason ? `Motivo: ${e.cancelReason}` : "Sem motivo informado",
          right: fmtShort(e.at),
        }))}
      />
    </Card>
  );
}
