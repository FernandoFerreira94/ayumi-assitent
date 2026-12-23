import "server-only";
import { and, eq, gt, inArray, ne } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { clients, services, tenants, waitlistEntries, waitlistOffers } from "@/db/schema";
import { lockTenant } from "@/features/blocks/core";
import { loadFreeSlots } from "@/features/hours/free";
import {
  MessagingOfflineError,
  MessagingQuotaError,
  MessagingRejectedError,
  sendFailReason,
  type MessagingPort,
} from "@/features/messaging/port";
import { quotaCode } from "@/features/messaging/send";
import { loadWaTenant, type WaTenant } from "@/features/messaging/provider";
import { recordMessage } from "@/features/messaging/store";
import { suggestedDeposit } from "@/features/wallet/rules";
import { toInstant } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { OPEN_STAGES, offerText } from "./answer-rules";

type Prepared = {
  clientId: string;
  clientName: string;
  phone: string | null;
  optedOut: boolean;
  service: string;
  serviceIds: string[];
  totalCents: number;
  depositRequired: boolean;
  depositPct: number;
  lengthMin: number;
};

/** Entrada que ainda espera (e não venceu), com a cliente e os serviços; null se não existe. */
async function prepare(tx: Tx, entryId: string, now: Date): Promise<Prepared | null> {
  const [e] = await tx
    .select()
    .from(waitlistEntries)
    .where(and(eq(waitlistEntries.id, entryId), eq(waitlistEntries.status, "waiting"), gt(waitlistEntries.expiresAt, now)));
  if (!e) return null;
  const [c] = await tx.select().from(clients).where(eq(clients.id, e.clientId));
  const svcs = await tx.select().from(services).where(inArray(services.id, e.serviceIds));
  const list = e.serviceIds.map((id) => svcs.find((s) => s.id === id));
  if (!c || list.length === 0 || list.some((s) => !s)) return null;
  const found = list as NonNullable<(typeof list)[number]>[];
  const [t] = await tx.select({ depositPct: tenants.depositPct }).from(tenants);
  return {
    clientId: c.id,
    clientName: c.name,
    phone: c.phoneE164,
    optedOut: c.optedOutAt !== null,
    service: found.map((s) => s.name).join(" + "),
    serviceIds: e.serviceIds,
    totalCents: found.reduce((n, s) => n + s.priceCents, 0),
    depositRequired: found.some((s) => s.depositRequired),
    depositPct: t?.depositPct ?? 30,
    // mesma conta do agendar: soma dos serviços + o maior intervalo
    lengthMin: found.reduce((n, s) => n + s.durationMin, 0) + Math.max(...found.map((s) => s.bufferMin)),
  };
}

async function slotIsFree(tx: Tx, p: Prepared, date: string, time: string, now: Date) {
  const free = await loadFreeSlots(tx, { from: date, days: 1, durationMin: p.lengthMin, now });
  return free.some((d) => d.date === date && d.times.includes(time));
}

/** Rascunho da oferta para a dona conferir antes de enviar: sinal sugerido e prévia do texto. */
export async function offerDraft(
  tx: Tx,
  entryId: string,
  date: string,
  time: string,
  now: Date = new Date(),
): Promise<
  ActionResult<{
    clientName: string;
    service: string;
    serviceIds: string[];
    totalCents: number;
    depositDefaultOn: boolean;
    suggestedDepositCents: number;
    preview: string;
  }>
> {
  const p = await prepare(tx, entryId, now);
  if (!p) return fail("NOT_FOUND");
  const suggestedDepositCents = suggestedDeposit(p.totalCents, p.depositPct);
  const depositDefaultOn = p.depositRequired;
  return ok({
    clientName: p.clientName,
    service: p.service,
    serviceIds: p.serviceIds,
    totalCents: p.totalCents,
    depositDefaultOn,
    suggestedDepositCents,
    preview: offerText({
      clientName: p.clientName,
      date,
      time,
      service: p.service,
      depositCents: depositDefaultOn ? suggestedDepositCents : null,
    }),
  });
}

/** Segunda chamada para o mesmo horário dentro dessa janela não envia de novo (duplo toque, retry). */
const RESEND_GUARD_MS = 60_000;

type Claimed = { p: Prepared; offerId: string; previous: typeof waitlistOffers.$inferSelect | null };

/**
 * Manda a oferta da vaga pelo WhatsApp e grava a conversa em `waitlist_offers` (stage 'offered').
 * Primeiro reserva a linha da oferta (sob o lock da agenda), depois envia fora da transação
 * (rede lenta não segura conexão); se o envio falha, a linha volta ao que era.
 */
export async function sendOffer(
  tenantId: string,
  input: { entryId: string; date: string; time: string; depositCents: number | null },
  deps: { portFor: (tenant: WaTenant) => Promise<MessagingPort | null>; now: Date },
): Promise<ActionResult<{ offerId: string }>> {
  const { entryId, date, time } = input;
  const depositCents = input.depositCents || null; // 0 = sem sinal
  const { now } = deps;
  const slotStart = toInstant(date, time);

  const wa = await loadWaTenant(getDb(), tenantId);
  const port = wa ? await deps.portFor(wa) : null;

  const claimed = await withTenant(tenantId, async (tx): Promise<ActionResult<Claimed>> => {
    await lockTenant(tx, tenantId);
    const p = await prepare(tx, entryId, now);
    if (!p) return fail("NOT_FOUND");
    if (!(await slotIsFree(tx, p, date, time, now))) return fail("SLOT_TAKEN");
    if (!p.phone) return fail("NO_PHONE");
    if (p.optedOut) return fail("CLIENT_OPTED_OUT");
    if (!port) return fail("WHATSAPP_OFFLINE");

    const [previous] = await tx
      .select()
      .from(waitlistOffers)
      .where(and(eq(waitlistOffers.entryId, entryId), eq(waitlistOffers.slotStart, slotStart)));
    if (previous?.stage === "offered" && previous.questionAt && now.getTime() - previous.questionAt.getTime() < RESEND_GUARD_MS) {
      return fail("LINK_RATE_LIMITED");
    }
    // Quem tinha outra oferta aberta continua na lista: a nova passa a ser a que espera resposta
    await tx
      .update(waitlistOffers)
      .set({ stage: "kept", answeredAt: now })
      .where(
        and(
          eq(waitlistOffers.entryId, entryId),
          ne(waitlistOffers.slotStart, slotStart),
          inArray(waitlistOffers.stage, OPEN_STAGES),
        ),
      );
    const fields = {
      stage: "offered" as const,
      questionAt: now,
      questionExternalId: null,
      depositCents,
      serviceIds: p.serviceIds,
      appointmentId: null,
      answeredAt: null,
    };
    const [row] = await tx
      .insert(waitlistOffers)
      .values({ tenantId, entryId, slotStart, notifiedAt: now, ...fields })
      .onConflictDoUpdate({ target: [waitlistOffers.entryId, waitlistOffers.slotStart], set: fields })
      .returning({ id: waitlistOffers.id });
    return ok({ p, offerId: row.id, previous: previous ?? null });
  });
  if (!claimed.ok) return claimed;
  const { p, offerId, previous } = claimed.data;

  const body = offerText({ clientName: p.clientName, date, time, service: p.service, depositCents });
  let externalId: string | null;
  try {
    externalId = (await port!.sendText(p.phone!, body)).id;
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "waitlist_offer_send_failed", entry: entryId, reason: sendFailReason(e) }));
    await withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      const mine = and(eq(waitlistOffers.id, offerId), eq(waitlistOffers.stage, "offered"), eq(waitlistOffers.questionAt, now));
      // o app não apaga ofertas: sem linha anterior, volta a 'notified' (a vaga continua avisada)
      if (!previous) {
        await tx
          .update(waitlistOffers)
          .set({ stage: "notified", questionAt: null, questionExternalId: null, depositCents: null })
          .where(mine);
        return;
      }
      await tx
        .update(waitlistOffers)
        .set({
          stage: previous.stage,
          questionAt: previous.questionAt,
          questionExternalId: previous.questionExternalId,
          depositCents: previous.depositCents,
          serviceIds: previous.serviceIds,
          appointmentId: previous.appointmentId,
          answeredAt: previous.answeredAt,
        })
        .where(mine);
    });
    if (e instanceof MessagingQuotaError) return fail(quotaCode(e));
    if (e instanceof MessagingOfflineError) return fail("WHATSAPP_OFFLINE");
    if (e instanceof MessagingRejectedError) return fail("WHATSAPP_INVALID_NUMBER");
    return fail("WHATSAPP_UNAVAILABLE");
  }

  return withTenant(tenantId, async (tx) => {
    await tx.update(waitlistOffers).set({ questionExternalId: externalId }).where(eq(waitlistOffers.id, offerId));
    await recordMessage(tx, tenantId, {
      clientId: p.clientId,
      direction: "out",
      kind: "waitlist",
      body,
      externalId,
    });
    return ok({ offerId });
  });
}
