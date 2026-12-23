import "server-only";
import { and, eq, inArray, sql, type AnyColumn } from "drizzle-orm";
import { CLIENT_LINK } from "@/db/author";
import { getDb, withTenant, type Tx } from "@/db/client";
import { appointments } from "@/db/schema";
import { editAppointment, moveAppointment } from "@/features/appointments/core";
import { isReserved } from "@/features/appointments/reservation";
import { lockTenant } from "@/features/blocks/core";
import { syncAppointmentSafe } from "@/features/google/server";
import { loadBusy, loadFreeSlots } from "@/features/hours/free";
import { fitsAt, weekdayOf } from "@/features/hours/slots";
import type { MessagingPort } from "@/features/messaging/port";
import { loadWaTenant, messagingForTenant } from "@/features/messaging/provider";
import { sendRescheduleNotice } from "@/features/messaging/reschedule-send";
import { publicBookingUrl } from "@/features/notifications/core";
import { slotLabel } from "@/features/reminders/text";
import { replaceOpenOffers } from "@/features/reschedule-offers/state";
import { sendToAll } from "@/features/push/core";
import { appointmentRecipientsOf } from "@/features/push/recipients-server";
import { pushFromEnv } from "@/features/push/webpush";
import { paidCentsSql } from "@/features/wallet/core";
import { addDays, formatTime, isDateStr, toInstant, todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";
import { clientActions, MAX_CHANGES_PER_HOUR, type ClientActions } from "./change-rules";
import { e2eFakePort, e2eFakeWhatsappFile } from "./e2e-fake";
import { findNext, swapCandidates, type NextRow } from "./home";
import { deviceIdentity } from "./identity";
import { bump, canonicalPhone, matchClients } from "./otp";
import { tenantBySlug } from "./public";

/** O horário que a pessoa está vendo. O navegador nunca tem o id: o servidor acha o horário e confere se ainda é este. */
export type Seen = { date: string; time: string };

/** Pontos de troca para teste: a porta de WhatsApp do salão e o push. */
export type ChangeDeps = {
  portFor: (tenantId: string) => Promise<MessagingPort | null>;
  push: ReturnType<typeof pushFromEnv>;
};
const realDeps = (): ChangeDeps => ({
  // O WhatsApp falso do e2e (e2e-fake.ts) só existe em Postgres local _test
  portFor: async (tenantId) => {
    const fake = e2eFakeWhatsappFile();
    if (fake) return e2eFakePort(fake);
    const wa = await loadWaTenant(getDb(), tenantId);
    return wa ? messagingForTenant(wa) : null;
  },
  // lido só na hora de avisar: configuração de push quebrada não impede a mudança
  get push() {
    return pushFromEnv();
  },
});

type Who = { device?: string; seen: Seen };
type Salon = NonNullable<Awaited<ReturnType<typeof tenantBySlug>>>;
type Found = { row: NextRow; actions: ClientActions; clientName: string };

/**
 * O próximo horário do telefone, só se ainda é o que a pessoa está vendo. Esperando o ok do salão ou o pagamento
 * também é null: nenhuma das três ações vale.
 */
async function seenNext(tx: Tx, tenantId: string, phone: string, seen: Seen, now: Date): Promise<Found | null> {
  const { client } = await matchClients(tx, phone);
  if (!client) return null;
  const row = await findNext(tx, tenantId, client.id, now);
  if (!row || row.facts.awaitingOwner || row.facts.onHold) return null;
  if (todayStr(row.startsAt) !== seen.date || formatTime(row.startsAt) !== seen.time) return null;
  return { row, actions: clientActions(row.facts, now), clientName: client.name };
}

/** O horário não mudou desde que foi lido: mesma linha, mesmo início, ainda em aberto. */
const stillSeen = (row: NextRow) =>
  and(
    eq(appointments.id, row.id),
    eq(appointments.startsAt, row.startsAt),
    inArray(appointments.status, ["pending_confirmation", "confirmed", "reschedule_requested"]),
  );

/** Leitura das folhas: identifica pelo aparelho e não grava nada no horário. */
async function reading<T>(
  slug: string,
  who: Who,
  now: Date,
  run: (tx: Tx, found: Found, t: Salon) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  try {
    const t = await tenantBySlug(slug);
    if (!t) return fail("NOT_FOUND");
    return await withTenant(t.id, async (tx) => {
      const dev = await deviceIdentity(tx, t.id, who.device ?? "", now);
      if (!dev) return fail("TICKET_INVALID");
      const found = await seenNext(tx, t.id, dev.phone, who.seen, now);
      return found ? run(tx, found, t) : fail("APPOINTMENT_CLOSED");
    });
  } catch (e) {
    log("error", "public_change_read_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

/** O que avisar depois do commit. */
type Change = {
  id: string;
  professionalId: string | null;
  kind: "moved" | "swapped" | "ask_reschedule" | "ask_cancel";
  startsAt: Date;
  clientName: string;
  /** Só em "moved": o horário já ficou confirmado por quem o escolheu (reserva com sinal em aberto não fica) */
  confirmed?: boolean;
};

/**
 * Toda gravação: aparelho → limite por telefone → numa transação, trava o salão, acha o horário visto e segura a linha
 * → grava. Os avisos saem só depois do commit e a falha deles não desfaz a mudança.
 */
async function changing<T>(
  slug: string,
  who: Who,
  now: Date,
  deps: ChangeDeps,
  run: (tx: Tx, found: Found, t: Salon) => Promise<ActionResult<{ value: T; change: Change }>>,
): Promise<ActionResult<T>> {
  try {
    const t = await tenantBySlug(slug);
    if (!t) return fail("NOT_FOUND");
    const dev = await withTenant(t.id, (tx) => deviceIdentity(tx, t.id, who.device ?? "", now));
    if (!dev) return fail("TICKET_INVALID");
    // Fora de transação: `bump` usa outra conexão e travaria o pool
    if ((await bump(`change:${t.id}:${canonicalPhone(dev.phone)}`, now)) > MAX_CHANGES_PER_HOUR)
      return fail("LINK_RATE_LIMITED");
    const done = await withTenant(t.id, async (tx) => {
      await lockTenant(tx, t.id);
      const found = await seenNext(tx, t.id, dev.phone, who.seen, now);
      if (!found) return fail("APPOINTMENT_CLOSED");
      // Nem tudo que o salão faz passa pela trava dele (ex.: cancelar): segura a linha até o commit
      const [held] = await tx.select({ id: appointments.id }).from(appointments).where(stillSeen(found.row)).for("update");
      return held ? run(tx, found, t) : fail("APPOINTMENT_CLOSED");
    }, CLIENT_LINK);
    if (!done.ok) return done;
    await announce(t.id, done.data.change, now, deps);
    return ok(done.data.value);
  } catch (e) {
    log("error", "public_change_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

const PUSH_TITLE: Record<Change["kind"], (who: string) => string> = {
  moved: (who) => `${who} remarcou pelo link`,
  swapped: (who) => `${who} trocou o serviço pelo link`,
  ask_reschedule: (who) => `${who} quer remarcar`,
  ask_cancel: (who) => `${who} quer cancelar`,
};

/**
 * WhatsApp à cliente (só quando o horário mudou), Google Agenda e push a quem atende e à dona/gerente. Cada um falha
 * sozinho.
 */
async function announce(tenantId: string, c: Change, now: Date, deps: ChangeDeps): Promise<void> {
  if (c.kind === "moved") {
    try {
      const port = await deps.portFor(tenantId).catch((e) => {
        log("warn", "public_change_port_failed", errCode(e));
        return null;
      });
      // `moveAppointment` marca o aviso no relógio real
      const at = new Date(Math.max(now.getTime(), Date.now()));
      await withTenant(tenantId, async (tx) => {
        if (c.confirmed) {
          // A gravação não deixou aviso na fila (o worker reabriria a confirmação): entra e sai nesta transação.
          // Se o salão já mudou o horário, não é mais o que a cliente confirmou: o aviso fica por conta do salão
          const [mine] = await tx
            .update(appointments)
            .set({ rescheduleNoticeAt: at })
            .where(
              and(eq(appointments.id, c.id), eq(appointments.startsAt, c.startsAt), eq(appointments.status, "confirmed")),
            )
            .returning({ id: appointments.id });
          if (!mine) return;
        }
        await sendRescheduleNotice(tx, tenantId, c.id, port, at, { confirmed: c.confirmed });
      });
    } catch (e) {
      log("warn", "public_change_notice_failed", errCode(e));
    }
  }
  const asked = c.kind === "ask_reschedule" || c.kind === "ask_cancel";
  if (!asked) await syncAppointmentSafe(tenantId, c.id).catch((e) => log("warn", "public_change_google_failed", errCode(e)));
  try {
    const { push } = deps;
    if (!push) return;
    // Fora de `withTenant`: lê a equipe com outra conexão
    const only = await appointmentRecipientsOf(tenantId, c.professionalId);
    const payload = {
      title: PUSH_TITLE[c.kind](firstName(c.clientName)),
      body: slotLabel(c.startsAt, now),
      url: asked ? "/pendencias" : publicBookingUrl(c.startsAt),
      tag: `link-change-${c.id}`,
    };
    await withTenant(tenantId, (tx) => sendToAll(tx, push, payload, only));
  } catch (e) {
    log("warn", "public_change_push_failed", errCode(e));
  }
}

/** Dias com horário para este atendimento: mesma duração e profissional, sem contar o lugar que ele já ocupa. */
function slotsFor(tx: Tx, row: NextRow, from: string, days: number, now: Date) {
  const durationMin = (row.endsAt.getTime() - row.startsAt.getTime()) / 60_000 + row.bufferMin;
  return loadFreeSlots(tx, { from, days, durationMin, now, professionalId: row.professionalId, ignoreId: row.id });
}

export function loadChangeSlots(
  slug: string,
  who: Who,
  now: Date,
): Promise<ActionResult<{ date: string; times: string[] }[]>> {
  return reading(slug, who, now, async (tx, { row, actions }, t) => {
    if (!actions.reschedule) return fail("APPOINTMENT_CLOSED");
    const days = await slotsFor(tx, row, todayStr(now), t.windowDays, now);
    // o horário atual não é opção: remarcar para ele não muda nada
    const others = days.map((d) =>
      d.date === who.seen.date ? { ...d, times: d.times.filter((time) => time !== who.seen.time) } : d,
    );
    return ok(others.filter((d) => d.times.length > 0));
  });
}

type SwapService = Awaited<ReturnType<typeof swapCandidates>>[number];

/** O serviço novo (com o intervalo dele) cabe começando onde o horário já começa? */
async function swapFits(tx: Tx, row: NextRow) {
  const date = todayStr(row.startsAt);
  const { week, busy } = await loadBusy(tx, { from: date, days: 1, professionalId: row.professionalId, ignoreId: row.id });
  return (s: SwapService) =>
    fitsAt({ date, day: week[weekdayOf(date)], time: formatTime(row.startsAt), durationMin: s.durationMin + s.bufferMin, busy });
}

export function loadSwapOptions(
  slug: string,
  who: Who,
  now: Date,
): Promise<ActionResult<{ id: string; name: string; priceCents: number; durationMin: number; fits: boolean }[]>> {
  return reading(slug, who, now, async (tx, { row, actions }) => {
    if (actions.swap !== "now") return fail("CHANGE_WHATSAPP");
    const fits = await swapFits(tx, row);
    return ok(
      (await swapCandidates(tx, row)).map((s) => ({
        id: s.id,
        name: s.name,
        priceCents: s.priceCents,
        durationMin: s.durationMin,
        fits: fits(s),
      })),
    );
  });
}

/** Erros da agenda da dona nos termos de quem está no link. */
function forClient(res: Extract<ActionResult, { ok: false }>): ActionResult<never> {
  if (res.code === "NOT_ALLOWED") return fail("APPOINTMENT_CLOSED");
  // A cliente não pode saber de reserva alheia, só que o horário não está livre
  if (res.code === "SLOT_RESERVED") return fail("SLOT_TAKEN", "time");
  return fail(res.code, res.field);
}

/** Grava o pedido por inteiro: o novo substitui o anterior, então cancelar não deixa dia preferido e vice-versa. */
async function saveRequest(tx: Tx, row: NextRow, pref: { date: string; time: string } | null, now: Date) {
  // Com aviso de remarcação na fila, os avisos gravados são do horário antigo (o zeramento ficava para o envio)
  const unlessQueued = (column: AnyColumn) => sql`case when ${appointments.rescheduleNoticeAt} is null then ${column} end`;
  const rows = await tx
    .update(appointments)
    .set({
      status: "reschedule_requested",
      replyAt: now,
      cancelAskedAt: pref ? null : now,
      linkRequestAt: now,
      reschedulePrefDate: pref?.date ?? null,
      reschedulePrefTime: pref?.time ?? null,
      reschedulePrefPeriod: null,
      reschedulePrefAt: pref ? now : null,
      // Aviso de remarcação do salão ainda na fila: ao sair, zeraria o pedido. A cliente acabou de ver este horário
      rescheduleNoticeAt: null,
      notifiedStartsAt: row.startsAt,
      reminderSentAt: unlessQueued(appointments.reminderSentAt),
      nudgeSentAt: unlessQueued(appointments.nudgeSentAt),
      noReplyAt: unlessQueued(appointments.noReplyAt),
    })
    .where(stillSeen(row))
    .returning({ id: appointments.id });
  // Responder "1" a uma oferta antiga moveria um horário que agora tem um pedido
  if (rows.length) await replaceOpenOffers(tx, row.id);
  return rows.length > 0;
}

export async function reschedulePublic(
  slug: string,
  input: Who & { date: string; time: string },
  now: Date,
  deps: ChangeDeps = realDeps(),
): Promise<ActionResult<{ outcome: "moved" | "requested" }>> {
  const { date, time } = input;
  if (!isDateStr(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return fail("VALIDATION", "time");
  return changing<{ outcome: "moved" | "requested" }>(slug, input, now, deps, async (tx, found, t) => {
    const { row, actions, clientName } = found;
    if (!actions.reschedule) return fail("APPOINTMENT_CLOSED");
    if (date === input.seen.date && time === input.seen.time) return fail("VALIDATION", "time");
    const today = todayStr(now);
    if (date < today || date > addDays(today, t.windowDays - 1)) return fail("SLOT_TAKEN", "time");
    const free = await slotsFor(tx, row, date, 1, now);
    if (!free.some((d) => d.times.includes(time))) return fail("SLOT_TAKEN", "time");

    if (actions.reschedule === "request") {
      if (!(await saveRequest(tx, row, { date, time }, now))) return fail("APPOINTMENT_CLOSED");
      const change: Change = { id: row.id, professionalId: row.professionalId, kind: "ask_reschedule", startsAt: row.startsAt, clientName };
      return ok({ value: { outcome: "requested" }, change });
    }

    // Lido antes de mover, que zera o status
    const [before] = await tx
      .select({
        status: appointments.status,
        startsAt: appointments.startsAt,
        depositRequestedCents: appointments.depositRequestedCents,
        paidCents: paidCentsSql,
      })
      .from(appointments)
      .where(eq(appointments.id, row.id));
    // Reserva com sinal em aberto continua reserva, senão o link do sinal não sai (APPOINTMENT_CLOSED)
    const confirmed = !isReserved(before, now);
    const startsAt = toInstant(date, time);
    const endsAt = new Date(startsAt.getTime() + (row.endsAt.getTime() - row.startsAt.getTime()));
    const moved = await moveAppointment(tx, t.id, row.id, startsAt, endsAt, "now");
    if (!moved.ok) return forClient(moved);
    // Foi a cliente que escolheu o horário: já está confirmado por ela. O aviso sai da fila já na gravação
    if (confirmed)
      await tx
        .update(appointments)
        .set({ status: "confirmed", rescheduleNoticeAt: null })
        .where(eq(appointments.id, row.id));
    const change: Change = { id: row.id, professionalId: row.professionalId, kind: "moved", startsAt, clientName, confirmed };
    return ok({ value: { outcome: "moved" }, change });
  });
}

export async function swapServicePublic(
  slug: string,
  input: Who & { serviceId: string },
  now: Date,
  deps: ChangeDeps = realDeps(),
): Promise<ActionResult> {
  return changing<void>(slug, input, now, deps, async (tx, { row, actions, clientName }, t) => {
    const service = (await swapCandidates(tx, row)).find((s) => s.id === input.serviceId);
    if (!service) return fail("NOT_FOUND", "serviceId");
    if (actions.swap !== "now") return fail("CHANGE_WHATSAPP");
    if (!(await swapFits(tx, row))(service)) return fail("SLOT_TAKEN", "time");
    const { date, time } = input.seen;
    // Mesmo início: o status fica como está e não há aviso de remarcação
    const edited = await editAppointment(tx, t.id, row.id, { date, time, serviceId: service.id }, "skip");
    if (!edited.ok) return forClient(edited);
    const { id, professionalId, startsAt } = row;
    return ok({ value: undefined, change: { id, professionalId, kind: "swapped", startsAt, clientName } });
  });
}

export async function requestCancelPublic(
  slug: string,
  input: Who,
  now: Date,
  deps: ChangeDeps = realDeps(),
): Promise<ActionResult> {
  return changing<void>(slug, input, now, deps, async (tx, { row, actions, clientName }) => {
    if (!actions.cancel || !(await saveRequest(tx, row, null, now))) return fail("APPOINTMENT_CLOSED");
    const { id, professionalId, startsAt } = row;
    return ok({ value: undefined, change: { id, professionalId, kind: "ask_cancel", startsAt, clientName } });
  });
}
