import "server-only";
import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { withTenant, type Tx } from "@/db/client";
import { CLIENT_WHATSAPP } from "@/db/author";
import { appointments, messages, services, waitlistEntries, waitlistOffers } from "@/db/schema";
import { insertAppointment } from "@/features/appointments/core";
import { lockTenant } from "@/features/blocks/core";
import { syncAppointmentSafe } from "@/features/google/server";
import { loadFreeSlots } from "@/features/hours/free";
import { AI_MIN_CONFIDENCE, ANSWER_WINDOW_HOURS, looksLikeAnswer } from "@/features/messaging/ai-policy";
import { sendBookingMessage } from "@/features/messaging/booking-send";
import type { InboundDeps } from "@/features/messaging/inbound";
import { parseIntent } from "@/features/messaging/replies";
import { recordMessage } from "@/features/messaging/store";
import { sendToAll } from "@/features/push/core";
import { appointmentRecipientsOf } from "@/features/push/recipients-server";
import { formatTime, todayStr } from "@/lib/dates";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";
import {
  ASK_DAY_TEXT,
  KEEP_OR_CHANGE_TEXT,
  KEPT_TEXT,
  OPEN_STAGES,
  REMOVED_TEXT,
  TAKEN_TEXT,
  changedText,
  parseOfferNumber,
  parseWaitPref,
  stripGreeting,
  prefFromDatePref,
  wantsOut,
  type OfferStage,
} from "./answer-rules";
import { WAITLIST_DAYS, openingLabel, preferenceText, type Shift } from "./rules";

/** A oferta só vale a mais de 2 h do horário (depois disso a dona já não consegue se preparar). */
const MIN_LEAD_MS = 2 * 3_600_000;
/** Máximo de respostas automáticas por oferta (da 1ª pergunta em diante). */
const MAX_AUTO_REPLIES = 3;

export type OpenOffer = {
  id: string;
  entryId: string;
  stage: "offered" | "declined" | "ask_day";
  slotStart: Date;
  questionAt: Date;
  serviceIds: string[];
  depositCents: number | null;
};

/**
 * Oferta da lista de espera esperando resposta desta cliente: pergunta feita há até 12 h, entrada ainda na fila e,
 * enquanto é só a oferta (`offered`), horário a mais de 2 h. Citada pelo `question_external_id` vale mesmo fora da
 * ordem; sem citação (ou citando outra coisa), a pergunta mais nova.
 */
export async function openOfferFor(
  tx: Tx,
  clientId: string,
  quotedId: string | null,
  now: Date,
): Promise<OpenOffer | null> {
  const open = and(
    eq(waitlistEntries.clientId, clientId),
    eq(waitlistEntries.status, "waiting"),
    gt(waitlistEntries.expiresAt, now),
    inArray(waitlistOffers.stage, OPEN_STAGES),
    gte(waitlistOffers.questionAt, new Date(now.getTime() - ANSWER_WINDOW_HOURS * 3_600_000)),
    sql`(${waitlistOffers.stage} <> 'offered' or ${waitlistOffers.slotStart} > ${new Date(now.getTime() + MIN_LEAD_MS).toISOString()}::timestamptz)`,
  );
  const find = async (extra?: ReturnType<typeof eq>) => {
    const [r] = await tx
      .select({
        id: waitlistOffers.id,
        entryId: waitlistOffers.entryId,
        stage: waitlistOffers.stage,
        slotStart: waitlistOffers.slotStart,
        questionAt: waitlistOffers.questionAt,
        serviceIds: waitlistOffers.serviceIds,
        entryServiceIds: waitlistEntries.serviceIds,
        depositCents: waitlistOffers.depositCents,
      })
      .from(waitlistOffers)
      .innerJoin(waitlistEntries, eq(waitlistEntries.id, waitlistOffers.entryId))
      .where(extra ? and(open, extra) : open)
      .orderBy(desc(waitlistOffers.questionAt))
      .limit(1);
    if (!r?.questionAt) return null;
    return {
      id: r.id,
      entryId: r.entryId,
      stage: r.stage as OpenOffer["stage"],
      slotStart: r.slotStart,
      questionAt: r.questionAt,
      serviceIds: r.serviceIds ?? r.entryServiceIds,
      depositCents: r.depositCents,
    } satisfies OpenOffer;
  };
  if (quotedId) {
    const quoted = await find(eq(waitlistOffers.questionExternalId, quotedId));
    if (quoted) return quoted;
  }
  return find();
}

/**
 * A mensagem é para a oferta (e não para um lembrete em aberto)? Citou a oferta = sim; citou outra coisa = não;
 * sem citação vale a pergunta mais nova: a oferta só vence se saiu depois do último lembrete/2º aviso em aberto.
 */
export async function offerBeatsReminder(
  tx: Tx,
  clientId: string,
  offer: OpenOffer,
  quotedId: string | null,
  now: Date,
): Promise<boolean> {
  if (quotedId) {
    const [hit] = await tx
      .select({ id: waitlistOffers.id })
      .from(waitlistOffers)
      .where(and(eq(waitlistOffers.id, offer.id), eq(waitlistOffers.questionExternalId, quotedId)));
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

type Ctx = {
  tenantId: string;
  client: { id: string; name: string; phone: string };
  offer: OpenOffer;
  text: string;
  media: boolean;
  aiEnabled: boolean;
  aiRules: string | null;
};
type Deps = InboundDeps & { now: Date };

type Pref = { weekdays: number[]; shifts: Shift[] };
type Decision =
  { kind: "accept" | "decline" | "keep" | "ask_day" | "out" | "handoff" | "ignore" } | ({ kind: "pref" } & Pref);

/** O que a cliente quis dizer. Regras primeiro (de graça); a IA só no texto livre da oferta, com certeza alta. */
async function decide(c: Ctx, deps: Deps): Promise<Decision> {
  const { offer, text } = c;
  if (c.media) return { kind: "handoff" };
  // Recado longo, lista: é conversa com a dona (silêncio por padrão)
  if (!looksLikeAnswer(text)) return { kind: "ignore" };
  const n = parseOfferNumber(text);
  const today = todayStr(deps.now);

  if (offer.stage === "offered") {
    if (n === 1) return { kind: "accept" };
    if (n === 2) return { kind: "decline" };
    const intent = parseIntent(text);
    if (intent === "confirm") return { kind: "accept" };
    if (intent === "cancel" || intent === "reschedule") return { kind: "decline" };
    if (c.aiEnabled && deps.classify) {
      const v = await deps.classify(text, c.aiRules).catch(() => null);
      if (v && v.confidence >= AI_MIN_CONFIDENCE) {
        if (v.intent === "confirm") return { kind: "accept" };
        if (v.intent === "cancel" || v.intent === "reschedule") {
          // A recusa já traz o dia ("só sábado"): vai direto para a preferência
          const p = v.preference && deps.extractDate ? await deps.extractDate(text, today).catch(() => null) : null;
          const pref = p ? prefFromDatePref(p) : null;
          return pref ? { kind: "pref", ...pref } : { kind: "decline" };
        }
      }
    }
    return { kind: "handoff" };
  }

  if (wantsOut(text)) return { kind: "out" };
  if (offer.stage === "declined") {
    if (n === 1) return { kind: "keep" };
    if (n === 2) return { kind: "ask_day" };
    if (n === null && parseIntent(text) === "confirm") return { kind: "keep" };
  }
  // declined e ask_day: o dia escrito (regra; só no ask_day a IA lê o dia)
  // Saudação sozinha ("boa tarde") não é preferência de turno: tira o cumprimento antes de ler
  const rule = n === null ? parseWaitPref(stripGreeting(text)) : null;
  if (rule) return { kind: "pref", ...rule };
  if (offer.stage === "ask_day" && n === null && stripGreeting(text) !== "" && c.aiEnabled && deps.extractDate) {
    const p = await deps.extractDate(text, today).catch(() => null);
    const pref = p ? prefFromDatePref(p) : null;
    if (pref) return { kind: "pref", ...pref };
  }
  return { kind: "handoff" };
}

/** Respostas automáticas desta oferta: as gravadas depois da última mensagem de oferta enviada à cliente. */
async function autoRepliesSince(tx: Tx, clientId: string, fallback: Date): Promise<number> {
  const [last] = await tx
    .select({ at: messages.createdAt })
    .from(messages)
    .where(and(eq(messages.clientId, clientId), eq(messages.direction, "out"), eq(messages.kind, "waitlist")))
    .orderBy(desc(messages.createdAt))
    .limit(1);
  const [{ n }] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(messages)
    .where(
      and(
        eq(messages.clientId, clientId),
        eq(messages.direction, "out"),
        eq(messages.kind, "auto_reply"),
        gte(messages.createdAt, last?.at ?? fallback),
      ),
    );
  return n;
}

/**
 * Troca a etapa só se a oferta ainda está na que lemos (duas mensagens ao mesmo tempo não aplicam duas vezes).
 * Etapa aberta = nova pergunta (renova `question_at`); final = respondida.
 */
async function moveStage(tx: Tx, offer: OpenOffer, to: OfferStage, now: Date): Promise<boolean> {
  const stillOpen = OPEN_STAGES.includes(to);
  const rows = await tx
    .update(waitlistOffers)
    .set(stillOpen ? { stage: to, questionAt: now, questionExternalId: null } : { stage: to, answeredAt: now })
    .where(and(eq(waitlistOffers.id, offer.id), eq(waitlistOffers.stage, offer.stage)))
    .returning({ id: waitlistOffers.id });
  return rows.length > 0;
}

/** Resposta automática à cliente, gravada na conversa. Falha só loga: o que mudou no banco já vale. */
async function replyToClient(c: Ctx, deps: Deps, body: string, asksAgain: boolean) {
  try {
    const port = await deps.portFor(c.tenantId);
    const sent = port ? await port.sendText(c.client.phone, body) : null;
    if (!sent) return;
    await withTenant(c.tenantId, async (tx) => {
      await recordMessage(tx, c.tenantId, {
        clientId: c.client.id,
        direction: "out",
        kind: "auto_reply",
        body,
        externalId: sent.id,
      });
      // A próxima mensagem da cliente que citar esta pergunta vale por ela
      if (asksAgain)
        await tx.update(waitlistOffers).set({ questionExternalId: sent.id }).where(eq(waitlistOffers.id, c.offer.id));
    });
  } catch (e) {
    log("warn", "waitlist_reply_failed", errCode(e));
  }
}

/** Push à dona e gerente e, com horário marcado, à profissional dele (`professionalId`). */
async function notifyOwner(c: Ctx, deps: Deps, professionalId: string | null, title: string, body: string) {
  const push = deps.push;
  if (!push) return;
  const only = await appointmentRecipientsOf(c.tenantId, professionalId);
  await withTenant(c.tenantId, (tx) =>
    sendToAll(tx, push, { title, body, url: "/vagas", tag: "waitlist-answer" }, only),
  ).catch((e) => log("warn", "waitlist_push_failed", errCode(e)));
}

type Booked =
  | { kind: "accepted"; appointmentId: string; professionalId: string }
  | { kind: "taken" } | { kind: "gone" } | { kind: "handoff" };

/** Aceite: trava a agenda, reconfere o horário e agenda; ocupado = TAKEN (a cliente segue na lista). */
async function book(c: Ctx, now: Date): Promise<Booked> {
  try {
    return await bookInTx(c, now);
  } catch (e) {
    if (e instanceof StageLost) return { kind: "gone" };
    throw e;
  }
}

/** A oferta mudou de etapa no meio do aceite: desfaz a transação inteira (sem agendamento). */
class StageLost extends Error {}

async function bookInTx(c: Ctx, now: Date): Promise<Booked> {
  const { offer } = c;
  const date = todayStr(offer.slotStart);
  const time = formatTime(offer.slotStart);
  return withTenant(c.tenantId, async (tx): Promise<Booked> => {
    await lockTenant(tx, c.tenantId);
    // Sob a trava: se outra mensagem já fechou a oferta, não agenda de novo
    const [cur] = await tx
      .select({ stage: waitlistOffers.stage })
      .from(waitlistOffers)
      .where(eq(waitlistOffers.id, offer.id));
    if (cur?.stage !== offer.stage) return { kind: "gone" };
    const [entry] = await tx
      .select({ id: waitlistEntries.id })
      .from(waitlistEntries)
      .where(and(eq(waitlistEntries.id, offer.entryId), eq(waitlistEntries.status, "waiting")));
    const svcs = await tx.select().from(services).where(inArray(services.id, offer.serviceIds));
    if (!entry || svcs.length !== offer.serviceIds.length || offer.slotStart.getTime() <= now.getTime()) {
      await moveStage(tx, offer, "handoff", now);
      return { kind: "handoff" };
    }
    const durationMin = svcs.reduce((n, s) => n + s.durationMin, 0) + Math.max(...svcs.map((s) => s.bufferMin));
    const free = await loadFreeSlots(tx, { from: date, days: 1, durationMin, now });
    const taken = async (): Promise<Booked> => {
      await moveStage(tx, offer, "taken", now);
      return { kind: "taken" };
    };
    if (!free.some((d) => d.date === date && d.times.includes(time))) return taken();
    const ins = await insertAppointment(tx, c.tenantId, {
      clientId: c.client.id,
      serviceIds: offer.serviceIds,
      date,
      time,
      depositRequestCents: offer.depositCents,
      createdBy: null,
      waitlistEntryId: offer.entryId,
    });
    if (!ins.ok) {
      if (ins.code === "SLOT_TAKEN") return taken();
      await moveStage(tx, offer, "handoff", now);
      return { kind: "handoff" };
    }
    if (!(await moveStage(tx, offer, "accepted", now))) throw new StageLost();
    await tx.update(waitlistOffers).set({ appointmentId: ins.data.id }).where(eq(waitlistOffers.id, offer.id));
    const [appt] = await tx
      .select({ professionalId: appointments.professionalId })
      .from(appointments)
      .where(eq(appointments.id, ins.data.id));
    return { kind: "accepted", appointmentId: ins.data.id, professionalId: appt.professionalId };
  }, CLIENT_WHATSAPP);
}

/**
 * A cliente respondeu à oferta da vaga (a oferta já foi achada e vale: `openOfferFor` + dona sem escrever depois).
 * Número sozinho → regra; texto livre → regras de palavras e, com IA ligada e certeza ≥ 0,9, o modelo; o que ninguém
 * entende vira aviso à dona (`handoff`). Silêncio por padrão: recado longo não muda nada. No máximo 3 respostas
 * automáticas por oferta.
 */
export async function answerOffer(c: Ctx, deps: Deps): Promise<void> {
  const { offer } = c;
  const now = deps.now;
  const first = firstName(c.client.name);
  const label = openingLabel(todayStr(offer.slotStart), formatTime(offer.slotStart));

  let d = await decide(c, deps);
  if (d.kind === "ignore") return;
  if (d.kind !== "handoff") {
    const used = await withTenant(c.tenantId, (tx) => autoRepliesSince(tx, c.client.id, offer.questionAt));
    if (used >= MAX_AUTO_REPLIES) d = { kind: "handoff" };
  }
  const move = (to: OfferStage, extra?: (tx: Tx) => Promise<void>) =>
    withTenant(c.tenantId, async (tx) => {
      if (!(await moveStage(tx, offer, to, now))) return false;
      await extra?.(tx);
      return true;
    });

  switch (d.kind) {
    case "handoff":
      if (await move("handoff")) await notifyOwner(c, deps, null, `${first} respondeu a oferta: confira a conversa`, "");
      return;
    case "decline":
      if (await move("declined")) await replyToClient(c, deps, KEEP_OR_CHANGE_TEXT, true);
      return;
    case "keep":
      if (await move("kept")) await replyToClient(c, deps, KEPT_TEXT, false);
      return;
    case "ask_day":
      if (await move("ask_day")) await replyToClient(c, deps, ASK_DAY_TEXT, true);
      return;
    case "out": {
      const done = await move("removed", async (tx) => {
        await tx
          .update(waitlistEntries)
          .set({ status: "removed" })
          .where(and(eq(waitlistEntries.id, offer.entryId), eq(waitlistEntries.status, "waiting")));
      });
      if (!done) return;
      await replyToClient(c, deps, REMOVED_TEXT, false);
      await notifyOwner(c, deps, null, `${first} saiu da lista de espera`, "Tirei da lista.");
      return;
    }
    case "pref": {
      const { weekdays, shifts } = d;
      const done = await move("changed", async (tx) => {
        await tx
          .update(waitlistEntries)
          .set({ weekdays, shifts, expiresAt: new Date(now.getTime() + WAITLIST_DAYS * 86_400_000) })
          .where(and(eq(waitlistEntries.id, offer.entryId), eq(waitlistEntries.status, "waiting")));
      });
      if (!done) return;
      await replyToClient(c, deps, changedText(weekdays, shifts), false);
      await notifyOwner(
        c,
        deps,
        null,
        `${first} mudou para ${preferenceText(weekdays, shifts)}`,
        "Preferência atualizada na lista.",
      );
      return;
    }
    case "accept": {
      const r = await book(c, now);
      if (r.kind === "gone") return;
      if (r.kind === "handoff") {
        await notifyOwner(c, deps, null, `${first} respondeu a oferta: confira a conversa`, "");
        return;
      }
      if (r.kind === "taken") {
        await replyToClient(c, deps, TAKEN_TEXT, false);
        await notifyOwner(c, deps, null, `${first} quis ${label}`, "Já estava ocupado. Continua na lista.");
        return;
      }
      // Depois do commit: mensagem de agendamento (com o sinal, se pedido) e Google; cada uma falha sozinha
      await sendBookingMessage(c.tenantId, r.appointmentId, now).catch((e) =>
        log("warn", "waitlist_booking_msg_failed", errCode(e)),
      );
      await syncAppointmentSafe(c.tenantId, r.appointmentId);
      await notifyOwner(
        c,
        deps,
        r.professionalId,
        `${first} aceitou ${label}`,
        offer.depositCents ? "Agendado, aguardando o sinal." : "Agendado.",
      );
      return;
    }
  }
}
