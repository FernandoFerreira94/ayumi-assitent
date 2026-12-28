/**
 * Desfaz e refaz uma ação da lista "o que eu fiz", pelos mesmos caminhos das telas. Tudo ou nada: roda num savepoint,
 * com o salão travado antes de ler, para o segundo toque (ou o outro aparelho) já ver o resultado do primeiro.
 */
import { and, eq, gt, isNull, max, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointmentEvents, appointments, clientLedger, clients, messages, professionals, tenants } from "@/db/schema";
import { professionalNames } from "@/features/appointment-history/store";
import { afterPaymentChange, depositPending, moveAppointment, setPayment, setStatus } from "@/features/appointments/core";
import type { Status } from "@/features/appointments/schema";
import { lockTenant } from "@/features/blocks/core";
import { effectiveEditNotice } from "@/features/messaging/reschedule-send";
import { clampOpenDepositCharge } from "@/features/payments/charges";
import { canAs, type Actor } from "@/features/team/permissions";
import { appointmentMoves, appointmentPaidCents, reversePayment, UNDO_PAYMENT_REASON } from "@/features/wallet/core";
import { appointmentPaid, sessionCover, walletNote, type Outcome } from "@/features/wallet/rules";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/errors";
import {
  asksNotice,
  blockReason,
  confirmedBySignal,
  returnSpan,
  UNDO_WINDOW_MS,
  undoKind,
  undoMessage,
  type ApptState,
  type BlockReason,
  type RawAction,
  type Span,
} from "./rules";
import { busySpans, findRawAction } from "./store";

export type Undone = {
  appointmentId: string;
  /** O id que refaz; null quando o que foi desfeito não entra no histórico (voltar a aguardar confirmação) */
  redoId: string | null;
  message: string;
  /**
   * Mensagem que quem chama manda depois de gravar; só quando a pessoa marcou "Avisar o cliente".
   * "off" = marcou, mas o aviso de cancelamento está desligado em Ajustes: nada sai
   */
  send: "moved" | "booking" | "off" | null;
  /** Destino do dinheiro quando a situação mudou (crédito, sinal retido, sessão do pacote) */
  wallet?: Outcome | null;
};

type Me = Actor & { tenantId: string; userId: string };

class Rollback extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

function stop(code: ErrorCode): never {
  throw new Rollback(code);
}

/** Recusa do core no meio do caminho: desfaz tudo e responde com um texto que faça sentido aqui. */
function must<T>(r: ActionResult<T>): T {
  if (r.ok) return r.data;
  if (r.code === "SLOT_RESERVED") return stop("SLOT_TAKEN");
  return stop(r.code === "NOT_ALLOWED" ? "UNDO_STALE" : r.code);
}

const BLOCKED: Partial<Record<BlockReason, ErrorCode>> = {
  busy: "SLOT_TAKEN",
  expired: "RECENT_UNDO_EXPIRED",
  spent: "CREDIT_SPENT",
};

/** `id`: `e:<evento>` ou `p:<pagamento>` desfaz; `r:<pagamento>` refaz um pagamento desfeito. */
export async function undoAction(
  tx: Tx,
  me: Me,
  id: string,
  notifyClient: boolean,
  now = new Date(),
): Promise<ActionResult<Undone>> {
  try {
    return await tx.transaction(async (sp) => {
      await lockTenant(sp, me.tenantId);
      await lockAppointment(sp, id);
      return ok(id.startsWith("r:") ? await redoPayment(sp, me, id.slice(2), now) : await undo(sp, me, id, notifyClient, now));
    });
  } catch (e) {
    if (e instanceof Rollback) return fail(e.code);
    throw e;
  }
}

/**
 * Trava a linha do horário antes de ler a situação: o envio do sinal e o pagamento online mexem nele sem travar o
 * salão. A ordem é sempre salão e depois horário.
 */
async function lockAppointment(tx: Tx, id: string) {
  const key = id.slice(2);
  const of = id.startsWith("e:")
    ? sql`(select x.appointment_id from appointment_events x where x.id = ${Number(key)})`
    : sql`(select x.appointment_id from client_ledger x where x.id = ${key})`;
  await tx.select({ id: appointments.id }).from(appointments).where(eq(appointments.id, of)).for("update");
}

async function undo(tx: Tx, me: Me, id: string, notifyClient: boolean, now: Date): Promise<Undone> {
  const { action, state } = (await findRawAction(tx, me, id)) ?? stop("NOT_FOUND");
  if (!canAs(me, action.payment ? "payment.register" : "agenda.edit", state.professionalId)) stop("FORBIDDEN");
  const target = returnSpan(action, state);
  const reason = blockReason(action, state, await busySpans(tx, target ? [target] : []), now);
  if (reason) stop(BLOCKED[reason] ?? "UNDO_STALE");

  const notify = notifyClient && asksNotice(action, state, now);
  const done = { appointmentId: state.id, message: undoMessage(action, state, await professionalNames(tx)) };
  const statusBefore = action.events[0]?.fromStatus as Status | undefined;

  switch (undoKind(action)) {
    case "payment": {
      const ledgerId = action.payment!.id;
      // Confirmado depois pelo envio do sinal: volta a aguardar junto com a anulação
      const before = statusBefore ?? (confirmedBySignal(action) ? "pending_confirmation" : undefined);
      await undoPayment(tx, me, state.id, ledgerId, before, now);
      return { ...done, redoId: `r:${ledgerId}`, send: null };
    }
    case "cancel": {
      const told = notify && (await cancelNoticeOn(tx, me.tenantId));
      const { wallet } = must(await setStatus(tx, state.id, "cancelled", now, me.userId, told));
      const message = done.message + walletNote(wallet);
      return { ...done, message, wallet, redoId: await newEventId(tx, state), send: notify && !told ? "off" : null };
    }
    case "move": {
      const moved = await moveBack(tx, me, action, state, target!, notify, now);
      return { ...done, redoId: await newEventId(tx, state), send: moved && notify ? "moved" : null };
    }
    case "status": {
      if (state.status === "cancelled" && state.professionalId) await requireActive(tx, state.professionalId);
      const { wallet } = must(await setStatus(tx, state.id, statusBefore!, now, me.userId));
      const message = done.message + walletNote(wallet);
      // Só o cancelamento pergunta pelo aviso entre as mudanças de situação
      return { ...done, message, wallet, redoId: await newEventId(tx, state), send: notify ? "booking" : null };
    }
  }
}

/** Anula só aquele lançamento. `statusBefore` vem quando ele também confirmou o horário. */
async function undoPayment(tx: Tx, me: Me, id: string, ledgerId: string, statusBefore: Status | undefined, now: Date) {
  if (!(await reversePayment(tx, ledgerId, me.userId))) stop("UNDO_STALE");
  const moves = await appointmentMoves(tx, [id]);
  const paid = appointmentPaid(moves, id);
  // Parte dele já virou outra coisa (crédito porque o valor baixou): anular contaria o mesmo dinheiro duas vezes.
  // A sessão do pacote conta como pago, mas não é dinheiro: fora dela para não esconder o buraco
  if (paid - sessionCover(moves, id) < 0) stop("UNDO_STALE");
  const [a] = await tx.select({ priceCents: appointments.priceCents }).from(appointments).where(eq(appointments.id, id));
  // O que sobrou ainda cobre o atendimento: continua pago
  if (paid < a!.priceCents)
    await tx.update(appointments).set({ paidAt: null, paymentMethod: null, paidBy: null }).where(eq(appointments.id, id));
  // Também cancela o "Recebi seu sinal" que ainda esperava para sair
  await afterPaymentChange(tx, id, false, false, now);
  if (statusBefore) must(await setStatus(tx, id, statusBefore, now, me.userId));
}

/** Volta dia, hora e profissional. A duração continua a atual. Devolve se o início mudou. */
async function moveBack(
  tx: Tx,
  me: Me,
  action: RawAction,
  state: ApptState,
  target: Span,
  notify: boolean,
  now: Date,
): Promise<boolean> {
  const professionalId = target.professionalId !== state.professionalId ? (target.professionalId ?? undefined) : undefined;
  if (professionalId) {
    if (!canAs(me, "agenda.edit", professionalId)) stop("FORBIDDEN");
    await requireActive(tx, professionalId);
  }
  const endsAt = new Date(target.start.getTime() + (state.endsAt.getTime() - state.startsAt.getTime()));
  const notice = notify ? "now" : "skip";
  const { moved } = must(
    await moveAppointment(tx, me.tenantId, state.id, target.start, endsAt, notice, undefined, professionalId),
  );
  if (moved) await clampOpenDepositCharge(tx, state.id, target.start);
  if (moved && !notify) await keepReminderQuiet(tx, me.tenantId, state.id, target.start, now);

  // Mudar zera a confirmação. Se o cliente não soube do horário novo, a situação de antes volta junto
  const before = action.events[0]!.fromStatus;
  const told = state.lastToldAt !== null && state.lastToldAt >= action.at;
  if (!told && (before === "confirmed" || before === "done")) {
    const [a] = await tx.select({ status: appointments.status }).from(appointments).where(eq(appointments.id, state.id));
    if (a!.status !== before) must(await setStatus(tx, state.id, before, now, me.userId));
  }
  return moved;
}

/** Profissional desativada depois da mudança: o horário voltaria para uma agenda que sumiu. */
async function requireActive(tx: Tx, professionalId: string) {
  const [pro] = await tx.select({ active: professionals.active }).from(professionals).where(eq(professionals.id, professionalId));
  if (!pro?.active) stop("UNDO_STALE");
}

/**
 * Mover zera o lembrete. Sem "Avisar o cliente", quem já tinha recebido um não pode receber outro por causa do
 * Desfazer. A tela de editar, neste caso (`effectiveEditNotice`), manda o aviso de remarcação; aqui nada sai.
 */
async function keepReminderQuiet(tx: Tx, tenantId: string, id: string, startsAt: Date, now: Date) {
  if ((await effectiveEditNotice(tx, tenantId, startsAt, "skip", now)) === "skip") return;
  const [reminded] = await tx
    .select({ id: messages.id })
    .from(messages)
    // O que falhou não chegou: igual ao `lastToldAt`
    .where(
      and(
        eq(messages.appointmentId, id),
        eq(messages.direction, "out"),
        eq(messages.kind, "reminder"),
        sql`${messages.delivery} is distinct from 'failed'`,
      ),
    )
    .limit(1);
  if (reminded) await tx.update(appointments).set({ reminderSentAt: now }).where(eq(appointments.id, id));
}

/** Aviso de cancelamento ligado em Ajustes > Mensagens. */
async function cancelNoticeOn(tx: Tx, tenantId: string) {
  const [t] = await tx.select({ on: tenants.cancelNotice }).from(tenants).where(eq(tenants.id, tenantId));
  return t?.on !== false;
}

/** `e:` da mudança que acabou de ser gravada; null se ela não entrou no histórico. */
async function newEventId(tx: Tx, state: ApptState): Promise<string | null> {
  const [r] = await tx
    .select({ id: max(appointmentEvents.id) })
    .from(appointmentEvents)
    .where(eq(appointmentEvents.appointmentId, state.id));
  return r?.id && r.id > state.lastEventId ? `e:${r.id}` : null;
}

async function redoPayment(tx: Tx, me: Me, ledgerId: string, now: Date): Promise<Undone> {
  const [row] = await tx
    .select({
      appointmentId: clientLedger.appointmentId,
      amountCents: clientLedger.amountCents,
      method: clientLedger.method,
      payee: clientLedger.payee,
    })
    .from(clientLedger)
    .where(and(eq(clientLedger.id, ledgerId), eq(clientLedger.kind, "payment"), eq(clientLedger.createdBy, me.userId)));
  const [reversal] = await tx
    .select({ id: clientLedger.id, createdAt: clientLedger.createdAt })
    .from(clientLedger)
    .where(
      and(
        eq(clientLedger.reversesId, ledgerId),
        eq(clientLedger.createdBy, me.userId),
        eq(clientLedger.reason, UNDO_PAYMENT_REASON),
      ),
    );
  if (!row?.appointmentId || !reversal) stop("NOT_FOUND");
  const id = row.appointmentId;
  const [a] = await tx
    .select({
      professionalId: appointments.professionalId,
      priceCents: appointments.priceCents,
      status: appointments.status,
      clientName: clients.name,
      bond: professionals.bond,
    })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .leftJoin(professionals, eq(professionals.id, appointments.professionalId))
    .where(eq(appointments.id, id));
  if (!a) stop("NOT_FOUND");
  if (!canAs(me, "payment.register", a.professionalId)) stop("FORBIDDEN");
  if (now.getTime() - reversal.createdAt.getTime() > UNDO_WINDOW_MS) stop("RECENT_UNDO_EXPIRED");

  // Dinheiro que entrou ou saiu do horário depois da anulação (inclusive um refazer anterior): não grava de novo.
  // O instante é comparado no banco, que guarda microssegundos.
  const [later] = await tx
    .select({ id: clientLedger.id })
    .from(clientLedger)
    .where(
      and(
        eq(clientLedger.appointmentId, id),
        isNull(clientLedger.reversesId),
        gt(clientLedger.createdAt, sql`(select x.created_at from client_ledger x where x.id = ${reversal.id})`),
      ),
    )
    .limit(1);
  const wanted = (await appointmentPaidCents(tx, id)) + row.amountCents;
  if (later || wanted > a.priceCents || (row.payee === "professional" && a.bond !== "rent")) stop("UNDO_STALE");

  const wasPending = await depositPending(tx, id);
  // Cancelado ou falta não aceita pagamento: setPayment recusa
  must(await setPayment(tx, id, { method: row.method, payee: row.payee, amountCents: wanted }, me.userId));
  await afterPaymentChange(tx, id, wasPending, false, now);
  const [added] = await tx
    .select({ id: clientLedger.id })
    .from(clientLedger)
    .where(
      and(
        eq(clientLedger.appointmentId, id),
        eq(clientLedger.kind, "payment"),
        eq(clientLedger.createdBy, me.userId),
        isNull(clientLedger.reversesId),
        eq(clientLedger.createdAt, sql`now()`),
      ),
    );
  return { appointmentId: id, redoId: added ? `p:${added.id}` : null, message: `Pagamento de ${a.clientName} refeito`, send: null };
}
