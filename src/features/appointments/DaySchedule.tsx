import { withTenant } from "@/db/client";
import { canAs } from "@/features/team/permissions";
import { requireTenant } from "@/lib/tenant";
import { AgendaDay, type ExternalSource } from "@/features/appointments/AgendaDay";
import { breakSpan, dayDots, daySpan, gridWindow, teamWeek, weekOf } from "@/features/appointments/agenda-grid";
import { AgendaRefresh } from "@/features/appointments/AgendaRefresh";
import { dayVersion } from "@/features/appointments/version";
import { forecastCents, listDay } from "@/features/appointments/core";
import { paymentView } from "@/features/appointments/payment";
import { parseSessionUse } from "@/features/wallet/session-use";
import { fixedLabel } from "@/features/fixed-slots/rules";
import { minuteOf } from "@/features/appointments/timeline";
import { WeekStrip } from "@/features/appointments/WeekStrip";
import { listBlocks, listClashes } from "@/features/blocks/core";
import { clipToDay, wholeDays, type DayRange } from "@/features/blocks/days";
import { guessAppointment } from "@/features/calendar-feed/match";
import { syncExternalCalendars } from "@/features/blocks/external-sync";
import { getHours } from "@/features/hours/core";
import { getWalletSettings } from "@/features/wallet/core";
import { weekdayOf } from "@/features/hours/slots";
import { NewBlockSheet } from "@/features/blocks/NewBlockSheet";
import { bookingOptions, serviceOptionsByPro } from "@/features/appointments/options";
import { teamServices } from "@/features/services/team-core";
import { searchClients } from "@/features/clients/core";
import { listBookable } from "@/features/services/core";
import { addDays, dayRange, formatBRL, todayStr } from "@/lib/dates";
import { phoneLabel } from "@/lib/phone";
import type { AgendaScope } from "@/features/team/agenda-scope";
import { withWeeks } from "@/features/team/agenda-scope-server";
import { proColor } from "@/features/team/colors";
import { listProfessionals } from "@/features/team/core";

/** Semanas carregadas antes e depois da semana do dia escolhido. */
const WEEK_RADIUS = 5;

/**
 * Dia da agenda (linha do dia com arrastar para remarcar, agendar e bloquear).
 * Usado no Painel (só hoje) e no Calendário (com a faixa de semanas), para os dois se comportarem igual.
 */
export async function DaySchedule({
  tenantId,
  date,
  withStrip,
  base = "/calendario",
  calendar = false,
  actions = true,
  scope,
  clientScopeId,
  openId,
}: {
  tenantId: string;
  date: string;
  withStrip: boolean;
  /** Página que recebe o dia escolhido na faixa da semana. */
  base?: string;
  calendar?: boolean;
  /** Fileira Bloquear/Agendar acima da linha do dia (o Painel não mostra: agenda pelo + da barra). */
  actions?: boolean;
  /** Profissional filtrada e opções do agendar (sem ele, a agenda do salão todo, como sempre). */
  scope?: AgendaScope;
  /** Login de profissional: o agendar lista só as clientes dela (`clients/scope-server.clientScopeOf`). */
  clientScopeId?: string;
  /** Agendamento cuja folha abre sozinha (vem de "Próximos" no Painel). */
  openId?: string;
}) {
  const prof = scope?.filterId;
  const today = todayStr();
  // Janela de semanas para a rolagem lateral da faixa; ao rolar além dela a faixa recentraliza
  const weeks = Array.from({ length: 2 * WEEK_RADIUS + 1 }, (_, i) => weekOf(addDays(date, (i - WEEK_RADIUS) * 7)));
  // Uma consulta para a janela toda: os pontinhos da faixa saem dela e o dia é filtrado daqui
  const weekRange: [Date, Date] = [dayRange(weeks[0][0])[0], dayRange(weeks[weeks.length - 1][6])[1]];

  const canOpenHoliday = canAs(await requireTenant(), "salon.settings");
  await syncExternalCalendars(tenantId);
  // Opções com o expediente de cada uma: "Todas" junta os expedientes e o agendar avisa pelo de quem atende
  const team = scope ? await withWeeks(tenantId, scope) : undefined;
  const all = !prof && team?.choices.length ? team.choices.map((c) => c.week!) : null;
  const { weekRows, dayBlocks, periods, clients, services, byPro, openHours, wallet, staff } = await withTenant(tenantId, async (tx) => {
    const blocksOfDay = await listBlocks(tx, dayRange(date), prof);
    return {
      // Expediente: o da filtrada; em "Todas", o do salão (do primeiro começo ao último fim, pausa só a comum)
      openHours: all ? teamWeek(all) : await getHours(tx, prof ?? scope?.defaultId),
      dayBlocks: blocksOfDay,
      // Dias inteiros do app (vão para a faixa): o período e quantos clientes ainda estão marcados nele.
      // Com filtro ou login de profissional, um bloqueio do salão todo conta só os dela.
      periods: await (async () => {
        const found = new Map<string, { range: DayRange; clashes: number }>();
        for (const b of blocksOfDay) {
          const range = b.source === "app" || b.source === "holiday" ? wholeDays(b) : null;
          if (!range) continue;
          const who = b.professionalId ?? prof ?? null;
          const clashes = await listClashes(tx, { date: range.from, endDate: range.to }, who);
          found.set(b.id, { range, clashes: clashes.length });
        }
        return found;
      })(),
      weekRows: await listDay(tx, weekRange, prof),
      clients: await searchClients(tx, "", clientScopeId),
      services: await listBookable(tx),
      byPro: team ? await teamServices(tx, team.choices.map((c) => c.id)) : undefined,
      wallet: await getWalletSettings(tx),
      // Só em "Todas": nome de quem foi desativada e ainda tem atendimento ou bloqueio no dia
      staff: all ? await listProfessionals(tx) : [],
    };
  });

  const rows = weekRows.filter((r) => todayStr(r.startsAt) === date);
  const version = dayVersion(rows, dayBlocks);
  const hours = daySpan(openHours[weekdayOf(date)]);
  // "Todas": fora do expediente só quando fica fora do de todas
  const shifts = all ? all.map((w) => daySpan(w[weekdayOf(date)])) : undefined;
  const span = (s: Date, e: Date) => ({ start: minuteOf(s), end: minuteOf(e) });
  const appointments = rows.map((r) => ({
    kind: "appointment" as const,
    ...span(r.startsAt, r.endsAt),
    id: r.id,
    clientId: r.clientId,
    clientName: r.clientName,
    clientPhone: phoneLabel(r.clientPhone),
    clientOptedOut: r.clientOptedOut,
    serviceId: r.serviceId,
    serviceName: r.serviceName,
    price: formatBRL(r.priceCents),
    priceCents: r.priceCents,
    status: r.status,
    color: r.serviceColor,
    discount:
      r.discountCents > 0
        ? {
            label: r.discountKind === "pct" ? `${r.discountValue}%` : formatBRL(r.discountCents),
            // O extra soma depois do desconto: a conta do desconto é só sobre os serviços
            from: formatBRL(r.priceCents + r.discountCents - r.extraCents),
            off: formatBRL(r.discountCents),
            to: formatBRL(r.priceCents - r.extraCents),
          }
        : null,
    extra: r.extraCents > 0 ? { label: r.extraLabel, value: formatBRL(r.extraCents) } : null,
    notes: r.notes,
    stars: r.stars,
    payment: paymentView(r),
    session: parseSessionUse(r.session),
    autoDone: r.status === "done" && r.autoDoneAt !== null,
    cancelAskedAt: r.cancelAskedAt,
    professionalId: r.professionalId,
    fixed: r.fixedSlotId
      ? {
          slotId: r.fixedSlotId,
          label: fixedLabel({ weekday: r.fixedWeekday!, time: r.fixedTime!, everyWeeks: r.fixedEveryWeeks! }),
        }
      : null,
  }));
  // Colunas do dia: as ativas na ordem da equipe e, no fim, quem foi desativada mas ainda aparece no dia
  const columns = all
    ? [
        ...team!.choices.map((c) => ({ ...c, inactive: false })),
        ...staff
          .filter((p) => !team!.choices.some((c) => c.id === p.id))
          .filter((p) => [...rows, ...dayBlocks].some((r) => r.professionalId === p.id))
          .map((p, i) => ({
            id: p.id,
            label: p.name,
            color: proColor(p.color, team!.choices.length + i),
            week: undefined,
            inactive: true,
          })),
      ].map(({ id, label, color, inactive, week }) => ({
        id,
        label,
        color,
        inactive,
        count: rows.filter((r) => r.professionalId === id).length,
        shift: daySpan(week?.[weekdayOf(date)] ?? null),
      }))
    : undefined;
  const colorOf = new Map((columns ?? team?.choices ?? []).map((c) => [c.id, c.color]));
  const blocks = dayBlocks.map((b) => {
    const external: ExternalSource | undefined = b.source === "google" || b.source === "icloud" ? b.source : undefined;
    return {
      kind: "block" as const,
      // Recortado no dia mostrado: um bloqueio que passa da meia-noite não estica a grade
      ...clipToDay(b, date),
      ...periods.get(b.id),
      id: b.id,
      reason: b.reason,
      professionalId: b.professionalId,
      external,
      // Título com o nome de uma cliente cadastrada: sugere "Transformar em agendamento"
      // Folga de feriado: em vez de remover, abre para atendimento (só quem decide pelo estabelecimento)
      holiday: b.source === "holiday" ? { date: b.externalUid!, canOpen: canOpenHoliday } : undefined,
      guess: external && b.reason ? guessAppointment(b.reason, clients, services) : null,
    };
  });
  const busyDays = new Set(weekRows.map((r) => todayStr(r.startsAt)));
  // Equipe: uma bolinha por profissional com atendimento no dia (sem `dots` fica o pontinho de sempre)
  const teamColors = team?.choices.length ? new Map(team.choices.map((c) => [c.id, c.color])) : null;
  const dotsOf = (d: string) =>
    teamColors ? dayDots(weekRows.filter((r) => todayStr(r.startsAt) === d), teamColors) : undefined;
  const n = rows.length;
  const summary =
    n === 0
      ? hours
        ? "Nenhum atendimento ainda"
        : "Estabelecimento fechado"
      : `${n} atendimento${n === 1 ? "" : "s"} · previsto ${formatBRL(forecastCents(rows))}`;

  return (
    <>
      <AgendaRefresh key={version} date={date} version={version} />
      {withStrip ? (
        <div data-tour="days">
          <WeekStrip
            date={date}
            today={today}
            summary={summary}
            base={base}
            calendar={calendar}
            weeks={weeks.map((wk) =>
              wk.map((w) => ({ date: w, has: busyDays.has(w), closed: !openHours[weekdayOf(w)], dots: dotsOf(w) })),
            )}
          />
        </div>
      ) : null}
      {/* No Calendário o corpo do dia desliza para o lado ao trocar de dia */}
      <div data-day-body={calendar || undefined}>
        <AgendaDay
          key={date}
          date={date}
          win={gridWindow([...appointments, ...blocks.filter((b) => !b.range)])}
          hours={hours}
          shifts={shifts}
          pause={breakSpan(openHours[weekdayOf(date)])}
          appointments={appointments.map((a) => ({ ...a, proColor: colorOf.get(a.professionalId ?? "") }))}
          team={columns && { columns }}
          blocks={blocks}
          nowMin={date === today ? minuteOf(new Date()) : null}
          {...bookingOptions(clients, services)}
          servicesByPro={serviceOptionsByPro(byPro)}
          week={openHours}
          depositPct={wallet.depositPct}
          professionals={team?.choices}
          professionalId={scope?.defaultId}
          openId={openId}
          blockButton={
            actions ? (
              <NewBlockSheet date={date} today={today} choices={team?.choices} defaultId={scope?.filterId} week={openHours} />
            ) : undefined
          }
        />
      </div>
    </>
  );
}
