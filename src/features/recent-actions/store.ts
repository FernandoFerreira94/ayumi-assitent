import { and, desc, eq, getTableColumns, gt, gte, inArray, isNotNull, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointmentEvents, appointments, blocks, clientLedger, clients, messages, services } from "@/db/schema";
import { professionalNames } from "@/features/appointment-history/store";
import { slotText } from "@/features/appointment-history/text";
import { serviceLabel } from "@/features/appointments/core";
import { paymentView } from "@/features/appointments/payment";
import { statusLabel } from "@/features/appointments/status-label";
import { canAs, type Actor } from "@/features/team/permissions";
import { creditAlreadySpent } from "@/features/wallet/rules";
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
  wholeWindow,
  type ActionEvent,
  type ApptState,
  type PaymentRow,
  type RawAction,
  type RecentAction,
  type Span,
} from "./rules";

type Me = Actor & { userId: string };

const eventsBy = (me: Me) =>
  and(eq(appointmentEvents.authorKind, "staff"), eq(appointmentEvents.authorUserId, me.userId));

/** Pagamentos marcados à mão pela pessoa: fora o do Mercado Pago, o automático de concluir e as anulações. */
const paymentsBy = (me: Me) =>
  and(
    eq(clientLedger.kind, "payment"),
    gt(clientLedger.amountCents, 0),
    eq(clientLedger.createdBy, me.userId),
    isNotNull(clientLedger.appointmentId),
    isNull(clientLedger.externalId),
    sql`${clientLedger.reason} is distinct from ${AUTO_DONE_REASON}`,
  );

const myEvents = (tx: Tx, me: Me, where: SQL | undefined): Promise<ActionEvent[]> =>
  tx
    .select({
      ...getTableColumns(appointmentEvents),
      // Vem junto, sem consulta por linha. Nomes por extenso: a subconsulta olha a linha de fora
      undidPayment: sql<boolean>`appointment_events.kind = 'resumed' and appointment_events.from_status = 'confirmed'
        and appointment_events.to_status = 'pending_confirmation' and exists (select 1 from client_ledger r
        where r.appointment_id = appointment_events.appointment_id and r.created_at = appointment_events.created_at
        and r.kind = 'payment' and r.reverses_id is not null)`,
    })
    .from(appointmentEvents)
    .where(and(eventsBy(me), where))
    .orderBy(desc(appointmentEvents.createdAt), desc(appointmentEvents.id));

async function myPayments(tx: Tx, me: Me, where: SQL | undefined): Promise<PaymentRow[]> {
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
      // Comparado no banco, que guarda microssegundos. Vem junto de cada pagamento, sem consulta por linha
      later: sql<PaymentRow["later"]>`(select coalesce(json_agg(json_build_object('kind', e.kind, 'authorKind', e.author_kind)
        order by e.id), '[]'::json) from appointment_events e
        where e.appointment_id = client_ledger.appointment_id and (e.created_at > client_ledger.created_at
          or (e.created_at = client_ledger.created_at and e.kind in ('approved', 'refused'))))`,
      paidLater: sql<boolean>`exists (select 1 from client_ledger n where n.appointment_id = client_ledger.appointment_id
        and n.kind = 'payment' and n.reverses_id is null and n.created_at > client_ledger.created_at)`,
    })
    .from(clientLedger)
    .where(and(paymentsBy(me), where))
    .orderBy(desc(clientLedger.createdAt));
  return rows as PaymentRow[]; // o `isNotNull` do filtro garante o appointmentId
}

/*
 * Corte da lista sem partir ação nem lote: em vez de `limit`, tudo desde o instante da linha número `max`
 * (o instante vem inteiro, por maior que seja o lote). Com menos linhas que isso, vale só o `since`.
 * Na subconsulta os nomes apontam para a tabela de dentro: ela não depende da linha de fora.
 */
function recentEvents(tx: Tx, me: Me, since: Date, max: number) {
  const at = appointmentEvents.createdAt;
  const nth = tx.select({ at }).from(appointmentEvents).where(eventsBy(me)).orderBy(desc(at)).offset(max - 1).limit(1);
  return and(gte(at, since), sql`${at} >= coalesce(${nth}, '-infinity')`);
}

function recentPayments(tx: Tx, me: Me, since: Date, max: number) {
  const at = clientLedger.createdAt;
  const nth = tx.select({ at }).from(clientLedger).where(paymentsBy(me)).orderBy(desc(at)).offset(max - 1).limit(1);
  return and(gte(at, since), sql`${at} >= coalesce(${nth}, '-infinity')`);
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
      blockedUntil: appointments.blockedUntil,
      status: appointments.status,
      lastEventId: sql`coalesce((select max(e.id) from appointment_events e where e.appointment_id = appointments.id), 0)`.mapWith(
        Number,
      ),
      lastToldAt: sql<Date | null>`(select max(m.created_at) from messages m
        where m.appointment_id = appointments.id and m.direction = 'out' and m.kind <> 'promo'
        and m.delivery is distinct from 'failed')`.mapWith(messages.createdAt),
      depositRequestedCents: appointments.depositRequestedCents,
      bookedVia: appointments.bookedVia,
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
  const spent = await spentCredits(tx, rows);
  return new Map(
    rows.map(({ phone, bookedVia, cancelAskedAt, paidAt, paymentMethod, owedCents, ...r }) => {
      const { depositRequestedCents, paidCents } = r;
      return [
        r.id,
        {
          state: { ...r, hasPhone: !!phone, viaLink: bookedVia === "public", creditSpent: spent.has(r.id) } satisfies ApptState,
          extra: { depositRequestedCents, cancelAskedAt, paidAt, paymentMethod, paidCents, owedCents },
        },
      ];
    }),
  );
}

/** Os cancelados e faltas cujo crédito o cliente já gastou: uma consulta só, com o extrato desses clientes. */
async function spentCredits(tx: Tx, rows: { id: string; clientId: string; status: ApptState["status"] }[]) {
  const lost = rows.filter((r) => r.status === "cancelled" || r.status === "no_show");
  if (!lost.length) return new Set<string>();
  const moves = await tx
    .select({
      clientId: clientLedger.clientId,
      kind: clientLedger.kind,
      amountCents: clientLedger.amountCents,
      appointmentId: clientLedger.appointmentId,
      clientPackageId: clientLedger.clientPackageId,
    })
    .from(clientLedger)
    .where(inArray(clientLedger.clientId, [...new Set(lost.map((r) => r.clientId))]));
  const spent = lost.filter((r) => creditAlreadySpent(moves.filter((m) => m.clientId === r.clientId), r.id));
  return new Set(spent.map((r) => r.id));
}

type Loaded = Awaited<ReturnType<typeof loadStates>> extends Map<string, infer V> ? V : never;

/**
 * O que ocupa os horários `targets` hoje: atendimentos não cancelados, com o intervalo depois (a mesma faixa da trava
 * `appointments_no_overlap`, então a falta também ocupa), e bloqueios.
 */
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
        ne(appointments.status, "cancelled"),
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
  const events = await myEvents(tx, me, eq(appointmentEvents.createdAt, at));
  const payments = await myPayments(tx, me, eq(clientLedger.createdAt, at));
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

export type AppointmentView = NonNullable<RecentAction["appointment"]>;

/** Um horário como está agora, para quem pode editar (o card de aviso do sino). null = não existe ou não pode. */
export async function loadAppointmentView(tx: Tx, me: Actor, id: string, now: Date): Promise<AppointmentView | null> {
  const loaded = (await loadStates(tx, [id])).get(id);
  if (!loaded || !canAs(me, "agenda.edit", loaded.state.professionalId)) return null;
  return appointmentView(loaded, now);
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
  const events = await myEvents(tx, me, recentEvents(tx, me, since, max));
  const payments = await myPayments(tx, me, recentPayments(tx, me, since, max));
  const actions = groupActions(...wholeWindow(events, payments, max));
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
