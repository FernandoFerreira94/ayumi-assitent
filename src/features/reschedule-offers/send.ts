import { and, eq, isNull, lte } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, clients, rescheduleOffers, services } from "@/db/schema";
import { serviceLabel } from "@/features/appointments/core";
import { MessagingOfflineError, MessagingQuotaError, MessagingRejectedError, sendFailReason, type MessagingPort } from "@/features/messaging/port";
import { recordMessage } from "@/features/messaging/store";
import { isQuietHour, nextSendable } from "@/features/reminders/quiet";
import { errCode, log } from "@/lib/log";
import { offerText, validateSlots } from "./rules";

export type OfferSendResult =
  | "sent"
  | "queued_6h"
  | "no_whatsapp"
  | "opted_out"
  | "invalid"
  | "offline"
  | "no_balance"
  | "paused";

const OPEN_STATUS = ["pending_confirmation", "confirmed", "reschedule_requested"];

/**
 * A profissional escolheu até 4 horários: manda uma mensagem só com as opções numeradas. Substitui a oferta aberta
 * anterior. De 21h às 6h a oferta fica guardada e sai às 6h (`sendQueuedRescheduleOffers`).
 */
export async function sendRescheduleOffer(
  tx: Tx,
  tenantId: string,
  appointmentId: string,
  rawSlots: { startsAt: Date; endsAt: Date }[],
  port: MessagingPort | null,
  now: Date,
  createdBy: string | null = null,
): Promise<OfferSendResult> {
  const valid = validateSlots(
    rawSlots.map((s) => s.startsAt),
    now,
  );
  if (typeof valid === "string") return "invalid";
  const byStart = new Map(rawSlots.map((s) => [s.startsAt.getTime(), s]));
  const slots = valid.map((d) => byStart.get(d.getTime())!);
  const [a] = await tx
    .select({
      status: appointments.status,
      clientId: clients.id,
      phone: clients.phoneE164,
      optedOut: clients.optedOutAt,
      service: serviceLabel,
    })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(eq(appointments.id, appointmentId));
  if (!a || !OPEN_STATUS.includes(a.status) || !a.phone) return "invalid";
  if (a.optedOut) return "opted_out";
  if (!port) return "no_whatsapp";
  const text = offerText(
    a.service,
    slots.map((s) => s.startsAt),
  );
  const row = {
    tenantId,
    appointmentId,
    slots: slots.map((s) => ({ startsAt: s.startsAt.toISOString(), endsAt: s.endsAt.toISOString() })),
    createdBy,
  };
  const replaceOld = () =>
    tx
      .update(rescheduleOffers)
      .set({ status: "replaced" })
      .where(and(eq(rescheduleOffers.appointmentId, appointmentId), eq(rescheduleOffers.status, "open")));
  if (isQuietHour(now)) {
    await replaceOld();
    // Fica guardada: `question_at` é a hora em que sai e o texto é montado na hora (sem id = ainda não enviada)
    await tx.insert(rescheduleOffers).values({ ...row, questionAt: nextSendable(now) });
    return "queued_6h";
  }
  try {
    const sent = await port.sendText(a.phone, text);
    await replaceOld();
    await tx.insert(rescheduleOffers).values({ ...row, questionAt: now, questionExternalId: sent.id });
    await recordMessage(tx, tenantId, {
      clientId: a.clientId,
      appointmentId,
      direction: "out",
      kind: "auto_reply",
      body: text,
      externalId: sent.id,
      createdAt: now,
    });
    return "sent";
  } catch (e) {
    log("warn", "reschedule_offer_send_failed", { appointment: appointmentId, reason: sendFailReason(e) });
    if (e instanceof MessagingQuotaError) return e.reason;
    return e instanceof MessagingOfflineError ? "offline" : e instanceof MessagingRejectedError ? "invalid" : "offline";
  }
}

/** Ofertas guardadas na noite: saem na primeira rodada fora do silêncio, se o horário continua em aberto. */
export async function sendQueuedRescheduleOffers(
  tx: Tx,
  tenantId: string,
  port: MessagingPort,
  now: Date,
): Promise<{ sent: number; failed: number }> {
  if (isQuietHour(now)) return { sent: 0, failed: 0 };
  const due = await tx
    .select()
    .from(rescheduleOffers)
    .where(
      and(
        eq(rescheduleOffers.status, "open"),
        isNull(rescheduleOffers.questionExternalId),
        lte(rescheduleOffers.questionAt, now),
      ),
    );
  let sent = 0;
  let failed = 0;
  for (const o of due) {
    const [a] = await tx
      .select({
        status: appointments.status,
        clientId: clients.id,
        phone: clients.phoneE164,
        optedOut: clients.optedOutAt,
        service: serviceLabel,
      })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(eq(appointments.id, o.appointmentId));
    const future = o.slots.filter((s) => new Date(s.startsAt) > now);
    if (!a || !OPEN_STATUS.includes(a.status) || !a.phone || a.optedOut || future.length === 0) {
      await tx.update(rescheduleOffers).set({ status: "expired" }).where(eq(rescheduleOffers.id, o.id));
      continue;
    }
    // Se algum horário já passou, as opções renumeram: a oferta guarda só os que seguem valendo
    const text = offerText(a.service, future.map((s) => new Date(s.startsAt)));
    try {
      const res = await port.sendText(a.phone, text);
      await tx
        .update(rescheduleOffers)
        .set({ slots: future, questionAt: now, questionExternalId: res.id })
        .where(eq(rescheduleOffers.id, o.id));
      await recordMessage(tx, tenantId, {
        clientId: a.clientId,
        appointmentId: o.appointmentId,
        direction: "out",
        kind: "auto_reply",
        body: text,
        externalId: res.id,
        createdAt: now,
      });
      sent++;
    } catch (e) {
      log("warn", "reschedule_offer_queued_failed", { offer: o.id, ...errCode(e) });
      failed++;
    }
  }
  return { sent, failed };
}
