import { and, desc, eq, gt, gte, inArray, isNull, lt, notInArray, or, sql, type SQL } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointmentEvents, appointments, blocks, clientLedger, clients, messages, services } from "@/db/schema";
import { professionalNames } from "@/features/appointment-history/store";
import { slotText, type EventRow } from "@/features/appointment-history/text";
import { serviceLabel } from "@/features/appointments/core";
import { paymentView } from "@/features/appointments/payment";
import { statusLabel } from "@/features/appointments/status-label";
import { canAs, type Actor } from "@/features/team/permissions";
import { AUTO_DONE_REASON, owedCentsSql, paidCentsSql } from "@/features/wallet/core";
import type { IconName } from "@/components/ui/Icon";
import { formatTime, todayStr } from "@/lib/dates";
import {
  actionTitle,
  asksNotice,
  blockReason,
  groupActions,
  isBatch,
  LIST_DAYS,
  LIST_MAX,
  primaryKind,
  REASON_TEXT,
  returnSpan,
  undoCancels,
  type ApptState,
  type PaymentRow,
  type RawAction,
  type RecentAction,
  type Span,
} from "./rules";

type Me = Actor & { userId: string };

const myEvents = (tx: Tx, me: Me, where: SQL, limit: number): Promise<EventRow[]> =>
  tx
    .select()
    .from(appointmentEvents)
    .where(and(eq(appointmentEvents.authorKind, "staff"), eq(appointmentEvents.authorUserId, me.userId), where))
    .orderBy(desc(appointmentEvents.createdAt), desc(appointmentEvents.id))
    .limit(limit);

/** Pagamentos marcados à mão pela pessoa: fora o do Mercado Pago, o automático de concluir e as anulações. */
async function myPayments(tx: Tx, me: Me, where: SQL, limit: number): Promise<PaymentRow[]> {
  const rows = await tx
    .select({
      id: clientLedger.id,
      appointmentId: clientLedger.appointmentId,
      amountCents: clientLedger.amountCents,
      method: clientLedger.method,
      createdAt: clientLedger.createdAt,
      // Nomes por extenso: sem join, o drizzle tiraria o nome da tabela e o `id` casaria com o da subconsulta
      reversed: sql<boolean>`exists (select 1 from client_ledger r where r.reverses_id = client_ledger.id)`,
      corrected: sql<boolean>`exists (select 1 from client_ledger r where r.reverses_id is not null
        and r.appointment_id = client_ledger.appointment_id and r.created_at = client_ledger.created_at)`,
    })
    .from(clientLedger)
    .where(
      and(
        eq(clientLedger.kind, "payment"),
        gt(clientLedger.amountCents, 0),
        eq(clientLedger.createdBy, me.userId),
        isNull(clientLedger.externalId),
        sql`${clientLedger.reason} is distinct from ${AUTO_DONE_REASON}`,
        where,
      ),
    )
    .orderBy(desc(clientLedger.createdAt))
    .limit(limit);
  return rows.filter((r): r is typeof r & { appointmentId: string } => r.appointmentId !== null);
}

/** No corte do limite o instante mais antigo pode vir pela metade (um lote pareceria uma ação só): sai inteiro. */
function wholeInstants<T extends { createdAt: Date }>(rows: T[], limit: number): T[] {
  if (rows.length < limit) return rows;
  const oldest = rows.at(-1)!.createdAt.getTime();
  const kept = rows.filter((r) => r.createdAt.getTime() !== oldest);
  return kept.length ? kept : rows;
}

/** Como o horário está agora, por id. `extra` é o que só a lista mostra. */
async function loadStates(tx: Tx, ids: string[]) {
  const rows = await tx
    .select({
      id: appointments.id,
      clientId: appointments.clientId,
      clientName: clients.name,
      phone: clients.phoneE164,
      serviceId: appointments.serviceId,
      serviceName: serviceLabel,
      professionalId: appointments.professionalId,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      status: appointments.status,
      lastEventId: sql`coalesce((select max(e.id) from appointment_events e where e.appointment_id = appointments.id), 0)`.mapWith(
        Number,
      ),
      lastToldAt: sql<Date | null>`(select max(m.created_at) from messages m
        where m.appointment_id = appointments.id and m.direction = 'out' and m.kind <> 'promo')`.mapWith(messages.createdAt),
      depositRequestedCents: appointments.depositRequestedCents,
      cancelAskedAt: appointments.cancelAskedAt,
      paidAt: appointments.paidAt,
      paymentMethod: appointments.paymentMethod,
      paidCents: paidCentsSql,
      owedCents: owedCentsSql,
    })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(inArray(appointments.id, ids));
  return new Map(
    rows.map(({ phone, depositRequestedCents, cancelAskedAt, paidAt, paymentMethod, paidCents, owedCents, ...r }) => [
      r.id,
      {
        state: { ...r, hasPhone: !!phone } satisfies ApptState,
        extra: { depositRequestedCents, cancelAskedAt, paidAt, paymentMethod, paidCents, owedCents },
      },
    ]),
  );
}

type Loaded = Awaited<ReturnType<typeof loadStates>> extends Map<string, infer V> ? V : never;

/** O que ocupa os horários `targets` hoje: atendimentos vivos (com o intervalo depois) e bloqueios. */
export async function busySpans(tx: Tx, targets: readonly Span[]): Promise<Span[]> {
  if (!targets.length) return [];
  const rows = await tx
    .select({
      appointmentId: sql<string | null>`${appointments.id}`,
      professionalId: sql<string | null>`${appointments.professionalId}`,
      start: appointments.startsAt,
      end: appointments.blockedUntil,
    })
    .from(appointments)
    .where(
      and(
        notInArray(appointments.status, ["cancelled", "no_show"]),
        or(...targets.map((t) => and(lt(appointments.startsAt, t.end), gt(appointments.blockedUntil, t.start)))),
      ),
    )
    .unionAll(
      tx
        .select({
          appointmentId: sql<string | null>`null::uuid`,
          professionalId: blocks.professionalId,
          start: blocks.startsAt,
          end: blocks.endsAt,
        })
        .from(blocks)
        .where(and(isNull(blocks.convertedAt), or(...targets.map((t) => and(lt(blocks.startsAt, t.end), gt(blocks.endsAt, t.start)))))),
    );
  return rows.map(({ appointmentId, ...r }) => (appointmentId ? { ...r, appointmentId } : r));
}

/**
 * A ação `e:<evento>` ou `p:<pagamento>` da própria pessoa, com o horário como está agora.
 * Não olha permissão nem prazo: quem desfaz confere (`canAs`, `blockReason`) e responde com o erro certo.
 */
export async function findRawAction(tx: Tx, me: Me, id: string): Promise<{ action: RawAction; state: ApptState } | null> {
  const match = /^(?:e:(\d{1,15})|p:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))$/i.exec(id);
  if (!match) return null;
  const [, eventId, ledgerId] = match;
  // O instante sai do próprio banco: ele guarda microssegundos, que o Date do JavaScript perde
  const at = eventId
    ? sql`(select x.created_at from appointment_events x where x.id = ${Number(eventId)} and x.author_user_id = ${me.userId})`
    : sql`(select x.created_at from client_ledger x where x.id = ${ledgerId} and x.created_by = ${me.userId})`;
  const events = await myEvents(tx, me, eq(appointmentEvents.createdAt, at), 1000);
  const payments = await myPayments(tx, me, eq(clientLedger.createdAt, at), 1000);
  const action = groupActions(events, payments).find((a) => a.id === id);
  if (!action) return null;
  const loaded = (await loadStates(tx, [action.appointmentId])).get(action.appointmentId);
  return loaded ? { action, state: loaded.state } : null;
}

const ICON: Record<NonNullable<ReturnType<typeof primaryKind>>, IconName> = {
  created: "calendar",
  moved: "reschedule",
  professional_changed: "reschedule",
  confirmed: "check",
  approved: "check",
  cancelled: "close",
  refused: "close",
  done: "checkCircle",
  no_show: "userX",
  reopened: "undo",
  resumed: "undo",
};

function look(a: RawAction): Pick<RecentAction, "icon" | "tone"> {
  if (a.payment) return { icon: "wallet", tone: "ok" };
  const kind = primaryKind(a)!;
  const tone =
    kind === "cancelled" || kind === "refused" || kind === "no_show"
      ? "fail"
      : kind === "confirmed" || kind === "approved" || kind === "done"
        ? "ok"
        : "plain";
  return { icon: isBatch(a) ? "list" : ICON[kind], tone };
}

function appointmentView({ state: s, extra }: Loaded, now: Date): NonNullable<RecentAction["appointment"]> {
  const status = statusLabel({ ...extra, status: s.status, startsAt: s.startsAt }, now, true);
  const closed = s.status === "cancelled" || s.status === "no_show";
  return {
    id: s.id,
    clientId: s.clientId,
    clientName: s.clientName,
    hasPhone: s.hasPhone,
    serviceId: s.serviceId,
    serviceName: s.serviceName,
    date: todayStr(s.startsAt),
    start: formatTime(s.startsAt),
    minutes: Math.round((s.endsAt.getTime() - s.startsAt.getTime()) / 60_000),
    status: s.status,
    statusText: status.text,
    statusTone: status.tone,
    dueCents: closed
      ? 0
      : paymentView({ ...extra, startsAt: s.startsAt, status: s.status, priceCents: extra.owedCents, now }).remainingCents,
  };
}

/** O que a própria pessoa fez nos últimos dias e ainda pode ver hoje, da mais nova para a mais antiga. */
export async function loadRecentActions(tx: Tx, me: Me, now: Date, limit = LIST_MAX): Promise<RecentAction[]> {
  const since = new Date(now.getTime() - LIST_DAYS * 24 * 3_600_000);
  const max = LIST_MAX * 3;
  const events = await myEvents(tx, me, gte(appointmentEvents.createdAt, since), max);
  const payments = await myPayments(tx, me, gte(clientLedger.createdAt, since), max);
  const actions = groupActions(wholeInstants(events, max), wholeInstants(payments, max));
  const idsOf = (a: RawAction) => [a.appointmentId, ...a.events.map((e) => e.appointmentId)];
  const states = await loadStates(tx, [...new Set(actions.flatMap(idsOf))]);

  // Trocou de papel ou de agenda: some o que não pode mais editar (no lote, basta um horário)
  const visible = actions
    .filter((a) =>
      idsOf(a).every((id) => {
        const s = states.get(id)?.state;
        return !!s && canAs(me, a.payment ? "payment.register" : "agenda.edit", s.professionalId);
      }),
    )
    .slice(0, limit)
    .map((action) => ({ action, loaded: states.get(action.appointmentId)! }));

  const busy = await busySpans(
    tx,
    visible.flatMap(({ action, loaded }) => returnSpan(action, loaded.state) ?? []),
  );
  const names = await professionalNames(tx);

  return visible.map(({ action, loaded }) => {
    const { state } = loaded;
    const reason = blockReason(action, state, busy, now);
    const batch = isBatch(action);
    return {
      id: action.id,
      at: action.at.toISOString(),
      ...actionTitle(action, state, names),
      slot: batch ? "" : slotText(state.startsAt),
      ...look(action),
      blocked: reason ? REASON_TEXT[reason] : null,
      asks: !reason && asksNotice(action, state, now),
      cancels: !reason && undoCancels(action),
      appointment: batch ? null : appointmentView(loaded, now),
    };
  });
}
