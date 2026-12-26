import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { EmptyState } from "@/components/feedback/EmptyState";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { syncExternalCalendars } from "@/features/blocks/external-sync";
import { searchClients } from "@/features/clients/core";
import { getHours } from "@/features/hours/core";
import { CustomSheet } from "@/features/hours/CustomSheet";
import { shortDayLabel } from "@/features/hours/custom-slots";
import { DayStrip } from "@/features/hours/DayStrip";
import { groupByPeriod, weekSummary } from "@/features/hours/periods";
import { ShareSheet } from "@/features/hours/ShareSheet";
import { listSlotLists } from "@/features/hours/slot-lists";
import { SlotButton } from "@/features/hours/SlotButton";
import { loadWeekView, type WeekDay } from "@/features/hours/week-view";
import { NewServiceSheet } from "@/features/services/NewServiceSheet";
import { isServiceColor, SERVICE_COLORS } from "@/features/services/catalog";
import { listBookable, listServices } from "@/features/services/core";
import { canEditServices } from "@/features/team/access";
import { loadAgendaScope } from "@/features/team/agenda-scope-server";
import { listProfessionals } from "@/features/team/core";
import { ProfessionalFilter } from "@/features/team/ProfessionalFilter";
import { listQueue } from "@/features/waitlist/core";
import { WaitlistCard } from "@/features/waitlist/WaitlistCard";
import { formatDayTitle, todayStr } from "@/lib/dates";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Vagas" };

const COLORS = Object.keys(SERVICE_COLORS);
const vagas = (n: number) => `${n} ${n === 1 ? "vaga" : "vagas"}`;

export default async function VagasPage({ searchParams }: PageProps<"/vagas">) {
  await connection(); // depende do relógio
  const { s, d } = await searchParams;
  const me = await requireTenantFor("/vagas");
  const { tenantId, role } = me;
  const today = todayStr();
  const now = new Date();
  const own = role === "professional"; // vê só as dela, sem filtro nem lista de espera
  const scope = await loadAgendaScope(me);

  await syncExternalCalendars(tenantId);
  const { services, all, lists, queue, team } = await withTenant(tenantId, async (tx) => ({
    // "Mostrar nas vagas" desligado tira o serviço da mensagem de horários livres
    services: (await listBookable(tx)).filter((x) => x.showInSlots),
    // todos, para o "+ Serviço" não deixar repetir nome
    all: (await listServices(tx)).map((x) => ({ id: x.id, name: x.name })),
    lists: await listSlotLists(tx),
    queue: own ? [] : await listQueue(tx, now),
    team: await listProfessionals(tx),
  }));
  // Seletor do "+ Adicionar à lista": só carrega os clientes quando a pílula aparece
  const clientOptions = queue.length
    ? await withTenant(tenantId, async (tx) => (await searchClients(tx, "")).map((c) => ({ id: c.id, label: c.name })))
    : [];
  const addService = canEditServices(role) ? <NewServiceSheet services={all} label="Novo serviço" /> : undefined;

  if (services.length === 0) {
    return (
      <PageShell back title="Vagas">
        <EmptyState
          icon="scissors"
          title="Nenhum serviço cadastrado"
          description="Para ver os horários livres, adicione um serviço."
          action={addService}
        />
      </PageShell>
    );
  }

  const service = services.find((x) => x.id === s) ?? services[0]!;
  const dots = Object.fromEntries(
    team.map((p, i) => [p.id, `var(--svc-${isServiceColor(p.color) ? p.color : COLORS[i % COLORS.length]}-ink)`]),
  );
  // De quem são as vagas: a profissional logada, a do filtro, todas; null = salão de uma agenda só
  const ids = own
    ? me.professionalId
      ? [me.professionalId]
      : []
    : scope.choices.length
      ? scope.filterId
        ? [scope.filterId]
        : scope.choices.map((p) => p.id)
      : null;
  const { days, filtered } = await withTenant(tenantId, async (tx) => ({
    days: await loadWeekView(tx, {
      from: today,
      days: 7,
      durationMin: service.durationMin + service.bufferMin,
      now,
      professionalIds: ids,
    }),
    filtered: !own && scope.filterId ? await getHours(tx, scope.filterId) : null,
  }));

  const general = !!ids && ids.length > 1;
  const names = new Map(scope.choices.map((p) => [p.id, p.label]));
  const slot = (day: WeekDay, time: string, free: string[]) => (
    <li key={time} className="grid">
      <SlotButton
        date={day.date}
        time={time}
        serviceId={service.id}
        serviceName={service.name}
        dayLabel={formatDayTitle(day.date)}
        free={
          general
            ? free.map((id) => ({ id, name: names.get(id)!, dot: dots[id]!, bookedToday: day.booked[id] ?? 0 }))
            : []
        }
        busyNames={general ? ids.filter((id) => !free.includes(id)).map((id) => names.get(id)!) : []}
      />
    </li>
  );
  const periods = (day: WeekDay, columns: string, counted: boolean) =>
    groupByPeriod(day.slots.map((x) => x.time)).map((g) => (
      <div key={g.period} className="pb-2">
        <h3 className="pb-1 text-xs font-bold uppercase tracking-wide text-muted">
          {g.period}
          {counted ? ` · ${vagas(g.times.length)}` : ""}
        </h3>
        <ul className={`grid gap-1.5 ${columns}`}>
          {g.times.map((t) => slot(day, t, day.slots.find((x) => x.time === t)!.free))}
        </ul>
      </div>
    ));

  const withSlots = days.filter((x) => x.slots.length > 0);
  const selected = days.find((x) => x.date === d) ?? withSlots[0] ?? days[0]!;
  const href = (serviceId: string, date?: string) => `/vagas?s=${serviceId}${date ? `&d=${date}` : ""}`;

  return (
    <PageShell back wide title="Vagas" subtitle="Toque num horário para agendar">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <WaitlistCard
          compact
          items={queue}
          clients={clientOptions}
          serviceChoices={services.map((x) => ({ id: x.id, name: x.name }))}
        />
        <div className="ml-auto flex items-center gap-2">
          <CustomSheet services={services.map((x) => ({ id: x.id, name: x.name }))} saved={lists} today={today} />
          {withSlots.length > 0 && (
            <ShareSheet
              serviceName={service.name}
              days={withSlots.map((x) => ({
                date: x.date,
                label: shortDayLabel(x.date),
                slots: x.slots.map((y) => y.time),
              }))}
            />
          )}
        </div>
      </div>
      <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <nav aria-label="Serviço" className="flex min-w-0 gap-2 overflow-x-auto pb-1">
          {services.map((x) => (
            <Link
              key={x.id}
              href={href(x.id, typeof d === "string" ? d : undefined)}
              // troca de serviço não entra no histórico: a seta de voltar sai da tela, não volta ao serviço anterior
              replace
              aria-current={x.id === service.id ? "true" : undefined}
              className={`escolha min-h-11 shrink-0 rounded-full px-4 py-2.5 text-sm font-bold ${x.id === service.id ? "btn-tint" : "btn-glass"}`}
            >
              {x.name}
            </Link>
          ))}
          {canEditServices(role) ? <NewServiceSheet services={all} /> : null}
        </nav>
        <div className="min-w-0 [&>div]:mb-0">
          <ProfessionalFilter choices={own ? [] : scope.choices} active={scope.filterId} allLabel="Geral" dots={dots} />
        </div>
      </div>
      {filtered ? (
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted">
          <span aria-hidden="true" className="size-2 rounded-full" style={{ background: dots[scope.filterId!] }} />
          {names.get(scope.filterId!)} · {weekSummary(filtered)}
        </p>
      ) : null}
      {withSlots.length === 0 ? (
        <EmptyState
          icon="clock"
          title="Sem vagas nos próximos dias"
          description="Confira o expediente em Ajustes > Expediente ou libere horários na agenda."
        />
      ) : (
        <>
          {/* Celular e tablet em pé: um dia por vez */}
          <div className="lg:hidden">
            <DayStrip
              days={days.map((x) => ({ date: x.date, count: x.slots.length, off: x.off }))}
              selected={selected.date}
              href={(date) => href(service.id, date)}
            />
            <section aria-label={formatDayTitle(selected.date)}>
              {selected.slots.length ? (
                periods(selected, "grid-cols-4", true)
              ) : (
                <p className="py-6 text-center font-semibold text-muted">
                  {selected.off ? "Folga neste dia" : "Sem vagas neste dia"}
                </p>
              )}
            </section>
          </div>
          {/* Desktop: a semana inteira em colunas da mesma largura */}
          <div className="hidden items-start gap-2 lg:grid lg:grid-cols-[repeat(7,minmax(0,1fr))]">
            {days.map((x) => (
              <section key={x.date} aria-label={formatDayTitle(x.date)} className="glass rounded-2xl px-2 py-3">
                <h2 className="flex items-center justify-between gap-1 pb-2 text-sm font-bold capitalize">
                  <span className="truncate">{shortDayLabel(x.date)}</span>
                  {x.slots.length ? (
                    <span className="rounded-full bg-soft px-2 text-xs text-primary-text">{x.slots.length}</span>
                  ) : null}
                </h2>
                {x.slots.length ? (
                  periods(x, "grid-cols-1 xl:grid-cols-2", false)
                ) : (
                  <p className="py-10 text-center text-sm font-semibold text-muted">{x.off ? "folga" : "sem vagas"}</p>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </PageShell>
  );
}
