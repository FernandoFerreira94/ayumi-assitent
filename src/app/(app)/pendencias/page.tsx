import type { Metadata } from "next";
import { connection } from "next/server";
import { EmptyState } from "@/components/feedback/EmptyState";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { AppointmentCard, DateBadge, TagPill, type CardTag } from "@/features/appointments/AppointmentCard";
import { paymentView } from "@/features/appointments/payment";
import { parseSessionUse } from "@/features/wallet/session-use";
import { CloseAllButton } from "@/features/appointments/CloseAllButton";
import { countPendencias, listPendencias } from "@/features/appointments/pendencias";
import { groupPendencias, type PendItem, type PendKind } from "@/features/appointments/pendencias-groups";
import { PendenciasBoard } from "@/features/appointments/PendenciasBoard";
import { listProfessionals } from "@/features/team/core";
import { RetrySyncButton } from "@/features/google/RetrySyncButton";
import { connectedProfessionalIds } from "@/features/google/server";
import { formatBRL, formatDayMonth, formatTime, relativeDayLabel, todayStr } from "@/lib/dates";
import { phoneLabel } from "@/lib/phone";
import { ownAgendaId } from "@/features/team/permissions";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Pendências" };

const TAGS: Record<PendKind, CardTag> = {
  remarcar: { label: "Remarcar", tone: "wait" },
  fechar: { label: "Fechar", tone: "rosa" },
  confirmar: { label: "Confirmar", tone: "lav" },
  google: { label: "Google", tone: "azul" },
};

const badge = (d: Date, late = false) => ({
  day: relativeDayLabel(d),
  time: formatTime(d),
  date: formatDayMonth(d),
  late,
});

export default async function PendenciasPage() {
  await connection();
  const me = await requireTenant();
  const { tenantId } = me;
  const google = await connectedProfessionalIds(tenantId);
  // Profissional: só as pendências dela, e o "Concluir todos" manda só os ids dela; dona/admin: o salão todo
  const own = ownAgendaId(me);
  const { p, pros } = await withTenant(tenantId, async (tx) => ({
    p: await listPendencias(tx, new Date(), google, own),
    pros: await listProfessionals(tx),
  }));
  const { grouped, items, groups } = groupPendencias(p, pros, !own && pros.filter((x) => x.active).length >= 2);
  const total = countPendencias(p);

  const card = ({ kind, row: r }: PendItem) =>
    kind === "google" ? (
      <li key={`${kind}-${r.id}`} className="glass flex min-w-0 flex-wrap items-center gap-3 rounded-2xl px-4 py-3">
        <DateBadge {...badge(r.startsAt)} />
        <div className="min-w-0 flex-1">
          <p className="font-bold">{r.clientName}</p>
          <p className="text-sm font-semibold text-muted">
            <TagPill {...TAGS.google} />
            {r.serviceName}
          </p>
        </div>
        <RetrySyncButton id={r.id} />
      </li>
    ) : (
      <AppointmentCard
        key={`${kind}-${r.id}`}
        id={r.id}
        time={`${formatDayMonth(r.startsAt)} ${formatTime(r.startsAt)}`}
        date={todayStr(r.startsAt)}
        start={formatTime(r.startsAt)}
        minutes={Math.round((r.endsAt.getTime() - r.startsAt.getTime()) / 60_000)}
        clientId={r.clientId}
        clientName={r.clientName}
        clientPhone={phoneLabel(r.clientPhone)}
        optedOut={r.clientOptedOut}
        serviceId={r.serviceId}
        serviceName={r.serviceName}
        price={formatBRL(r.priceCents)}
        professionalId={r.professionalId}
        status={r.status}
        cancelAskedAt={r.cancelAskedAt}
        payment={paymentView(r)}
        session={parseSessionUse(r.session)}
        past={kind === "fechar"}
        dateBadge={badge(r.startsAt, kind === "fechar")}
        tag={TAGS[kind]}
        byAi={r.byAi}
      />
    );

  const grid = (list: PendItem[]) => (
    <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">{list.map(card)}</ul>
  );
  const closeAll = (list: PendItem[], label?: (n: number) => string) => {
    const late = list.filter((i) => i.kind === "fechar").map(({ row }) => ({ id: row.id, status: row.status }));
    return late.length > 1 ? <CloseAllButton items={late} label={label?.(late.length)} /> : null;
  };

  return (
    <PageShell back wide={total > 1} title="Pendências" subtitle={total ? `${total} para resolver` : undefined}>
      {total === 0 ? (
        <EmptyState
          icon="checkCircle"
          title="Tudo em dia"
          description="Nenhum atendimento esperando confirmação, fechamento ou envio ao Google."
        />
      ) : grouped ? (
        <PendenciasBoard
          total={total}
          blocks={groups.map((g) => ({
            id: g.id,
            name: g.name,
            color: g.color,
            count: g.items.length,
            head: closeAll(g.items, (n) => `Concluir os ${n} que já passaram`),
            content: grid(g.items),
          }))}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3">
          <div className="justify-self-end empty:hidden">{closeAll(items)}</div>
          {grid(items)}
        </div>
      )}
    </PageShell>
  );
}
