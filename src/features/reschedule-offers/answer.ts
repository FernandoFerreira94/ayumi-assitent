import "server-only";
import { and, desc, eq, gt, gte, isNotNull, isNull, lte, inArray } from "drizzle-orm";
import { withTenant, type Tx } from "@/db/client";
import { CLIENT_WHATSAPP } from "@/db/author";
import { appointments, rescheduleOffers, tenants } from "@/db/schema";
import { moveAppointment } from "@/features/appointments/core";
import { syncAppointmentSafe } from "@/features/google/server";
import { ANSWER_WINDOW_HOURS } from "@/features/messaging/ai-policy";
import type { InboundDeps } from "@/features/messaging/inbound";
import { sendRescheduleNotice } from "@/features/messaging/reschedule-send";
import { sendToAll } from "@/features/push/core";
import { appointmentRecipientsOf } from "@/features/push/recipients-server";
import { recordMessage } from "@/features/messaging/store";
import { formatTime } from "@/lib/dates";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";
import { DECLINED_REPLY, offerDay, pickOption } from "./rules";

export type OpenRescheduleOffer = {
  id: string;
  appointmentId: string;
  slots: { startsAt: string; endsAt: string }[];
  questionAt: Date;
};

/**
 * Oferta de horários esperando a resposta desta cliente: enviada (com id), há até 12 h. Citada pelo
 * `question_external_id` vale mesmo fora da ordem; sem citação, a mais nova.
 */
export async function openRescheduleOfferFor(
  tx: Tx,
  clientId: string,
  quotedId: string | null,
  now: Date,
): Promise<OpenRescheduleOffer | null> {
  const open = and(
    eq(appointments.clientId, clientId),
    eq(rescheduleOffers.status, "open"),
    isNotNull(rescheduleOffers.questionExternalId),
    lte(rescheduleOffers.questionAt, now),
    gte(rescheduleOffers.questionAt, new Date(now.getTime() - ANSWER_WINDOW_HOURS * 3_600_000)),
  );
  const find = async (extra?: ReturnType<typeof eq>) => {
    const [r] = await tx
      .select({
        id: rescheduleOffers.id,
        appointmentId: rescheduleOffers.appointmentId,
        slots: rescheduleOffers.slots,
        questionAt: rescheduleOffers.questionAt,
      })
      .from(rescheduleOffers)
      .innerJoin(appointments, eq(appointments.id, rescheduleOffers.appointmentId))
      .where(extra ? and(open, extra) : open)
      .orderBy(desc(rescheduleOffers.questionAt))
      .limit(1);
    return r ?? null;
  };
  if (quotedId) {
    const quoted = await find(eq(rescheduleOffers.questionExternalId, quotedId));
    if (quoted) return quoted;
  }
  return find();
}

/**
 * A mensagem é para a oferta (e não para um lembrete em aberto)? Citou a oferta = sim; citou outra coisa = não;
 * sem citação vale a pergunta mais nova: a oferta só vence se saiu depois do último lembrete/2º aviso em aberto.
 */
export async function rescheduleOfferBeatsReminder(
  tx: Tx,
  clientId: string,
  offer: OpenRescheduleOffer,
  quotedId: string | null,
  now: Date,
): Promise<boolean> {
  if (quotedId) {
    const [hit] = await tx
      .select({ id: rescheduleOffers.id })
      .from(rescheduleOffers)
      .where(and(eq(rescheduleOffers.id, offer.id), eq(rescheduleOffers.questionExternalId, quotedId)));
    return !!hit;
  }
  const opens = await tx
    .select({ reminderAt: appointments.reminderSentAt, nudgeAt: appointments.nudgeSentAt })
    .from(appointments)
    .where(
      and(
        eq(appointments.clientId, clientId),
        isNotNull(appointments.reminderSentAt),
        isNull(appointments.replyAt),
        eq(appointments.awaitingOwner, false),
        inArray(appointments.status, ["pending_confirmation", "confirmed"]),
        gt(appointments.startsAt, now),
      ),
    );
  if (opens.length === 0) return true;
  const latest = Math.max(...opens.map((o) => Math.max(o.reminderAt!.getTime(), o.nudgeAt?.getTime() ?? 0)));
  return offer.questionAt.getTime() > latest;
}

/** Quem recebe o push desta oferta: a profissional do horário, dona e gerente. Chamar fora de `withTenant`. */
async function offerRecipients(tenantId: string, appointmentId: string) {
  try {
    const [a] = await withTenant(tenantId, (tx) =>
      tx
        .select({ professionalId: appointments.professionalId })
        .from(appointments)
        .where(eq(appointments.id, appointmentId)),
    );
    return await appointmentRecipientsOf(tenantId, a?.professionalId ?? null);
  } catch (e) {
    // Sem saber de quem é o horário: todos os aparelhos (melhor repetido do que perder o aviso)
    log("warn", "reschedule_offer_recipients_failed", errCode(e));
    return undefined;
  }
}

type Ctx = {
  tenantId: string;
  client: { id: string; name: string; phone: string };
  offer: OpenRescheduleOffer;
  text: string;
};

/**
 * Resposta da cliente à oferta. Só o número vale; qualquer outro texto é conversa com a profissional e a oferta
 * segue aberta. A última opção ("nenhum desses") recusa: ver `declineRescheduleOffer`. O número fecha a oferta (update condicional em `open`: webhook repetido não move duas vezes) e,
 * no modo "remarcar sozinho" com o horário livre, move pelo caminho do Remarcar e manda o aviso "foi remarcado".
 * Ocupado, já passado ou modo "avisar": fica `chosen` e a profissional recebe o aviso.
 */
export async function answerRescheduleOffer(c: Ctx, deps: InboundDeps & { now: Date }): Promise<void> {
  const { offer } = c;
  const n = pickOption(c.text, offer.slots.length);
  if (n === null) return;
  if (n === "none") return declineRescheduleOffer(c, deps);
  const slot = offer.slots[n - 1];
  const startsAt = new Date(slot.startsAt);
  const endsAt = new Date(slot.endsAt);
  const now = deps.now;
  const label = `${offerDay(startsAt).toLowerCase()} às ${formatTime(startsAt)}`;
  const who = firstName(c.client.name);
  try {
    const outcome = await withTenant(c.tenantId, async (tx) => {
      const claimed = await tx
        .update(rescheduleOffers)
        .set({ status: "chosen", chosenIndex: n - 1 })
        .where(and(eq(rescheduleOffers.id, offer.id), eq(rescheduleOffers.status, "open")))
        .returning({ id: rescheduleOffers.id });
      if (!claimed.length) return "gone" as const;
      const [t] = await tx
        .select({ auto: tenants.rescheduleOfferAuto })
        .from(tenants)
        .where(eq(tenants.id, c.tenantId));
      if (!t?.auto) return "chosen" as const;
      if (startsAt.getTime() <= now.getTime()) return "busy" as const;
      const moved = await moveAppointment(tx, c.tenantId, offer.appointmentId, startsAt, endsAt, "now");
      if (!moved.ok) return "busy" as const;
      await tx
        .update(rescheduleOffers)
        .set({ status: "accepted" })
        .where(eq(rescheduleOffers.id, offer.id));
      return "accepted" as const;
    }, CLIENT_WHATSAPP);
    if (outcome === "gone") return;
    if (outcome === "accepted") {
      const port = await deps.portFor(c.tenantId).catch(() => null);
      // O aviso já está marcado para agora; sai pelo caminho de sempre do Remarcar
      const at = new Date(Math.max(now.getTime(), Date.now()));
      await withTenant(c.tenantId, (tx) => sendRescheduleNotice(tx, c.tenantId, offer.appointmentId, port, at));
      await syncAppointmentSafe(c.tenantId, offer.appointmentId).catch(() => undefined);
    }
    const push = deps.push;
    if (!push) return;
    const only = await offerRecipients(c.tenantId, offer.appointmentId);
    const tag = `reschedule-offer-${offer.appointmentId}`;
    const notice =
      outcome === "accepted"
        ? { title: `${who} escolheu ${label}`, body: "O horário foi remarcado.", url: "/agenda", tag }
        : {
            title:
              outcome === "busy"
                ? `${who} escolheu ${label}, mas o horário foi ocupado`
                : `${who} escolheu ${label}`,
            body: outcome === "busy" ? "Nada foi remarcado. Ofereça outro horário." : "Toque para remarcar.",
            url: "/pendencias",
            tag,
          };
    await withTenant(c.tenantId, (tx) => sendToAll(tx, push, notice, only));
  } catch (e) {
    log("warn", "reschedule_offer_answer_failed", errCode(e));
  }
}


/**
 * "Nenhum desses dá para mim": fecha a oferta como `declined` (update condicional: webhook repetido não responde
 * duas vezes), pede à cliente o dia e horário que ela prefere e avisa a profissional. O horário continua em
 * "quer remarcar": o dia que a cliente mandar em seguida é lido como preferência pelo caminho de sempre.
 */
async function declineRescheduleOffer(c: Ctx, deps: InboundDeps & { now: Date }): Promise<void> {
  const { offer } = c;
  try {
    const claimed = await withTenant(c.tenantId, (tx) =>
      tx
        .update(rescheduleOffers)
        .set({ status: "declined" })
        .where(and(eq(rescheduleOffers.id, offer.id), eq(rescheduleOffers.status, "open")))
        .returning({ id: rescheduleOffers.id }),
    );
    if (!claimed.length) return;
    const port = await deps.portFor(c.tenantId).catch(() => null);
    if (port) {
      try {
        const sent = await port.sendText(c.client.phone, DECLINED_REPLY);
        await withTenant(c.tenantId, (tx) =>
          recordMessage(tx, c.tenantId, {
            clientId: c.client.id,
            appointmentId: offer.appointmentId,
            direction: "out",
            kind: "auto_reply",
            body: DECLINED_REPLY,
            externalId: sent.id,
            createdAt: deps.now,
          }),
        );
      } catch (e) {
        // Sem a resposta automática a profissional ainda é avisada e segue pela conversa
        log("warn", "reschedule_offer_decline_reply_failed", errCode(e));
      }
    }
    const push = deps.push;
    if (push) {
      const only = await offerRecipients(c.tenantId, offer.appointmentId);
      await withTenant(c.tenantId, (tx) =>
        sendToAll(
          tx,
          push,
          {
            title: `${firstName(c.client.name)}: nenhum dos horários serve`,
            body: "Veja o dia que ela pedir e ofereça outros horários.",
            url: "/pendencias",
            tag: `reschedule-offer-${offer.appointmentId}`,
          },
          only,
        ),
      );
    }
  } catch (e) {
    log("warn", "reschedule_offer_decline_failed", errCode(e));
  }
}
