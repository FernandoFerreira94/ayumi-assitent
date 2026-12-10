import "server-only";
import { and, eq, gt, inArray, ne } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { clients, services, tenants, waitlistEntries, waitlistOffers } from "@/db/schema";
import { lockTenant } from "@/features/blocks/core";
import { loadFreeSlots } from "@/features/hours/free";
import {
  MessagingOfflineError,
  MessagingRejectedError,
  sendFailReason,
  type MessagingPort,
} from "@/features/messaging/port";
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
  const p = await prepare(tx, entryId, new Date());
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

/**
 * Manda a oferta da vaga pelo WhatsApp e grava a conversa em `waitlist_offers` (stage 'offered').
 * Confere tudo antes de enviar; o envio fica fora da transação (rede lenta não segura conexão).
 */
export async function sendOffer(
  tenantId: string,
  input: { entryId: string; date: string; time: string; depositCents: number | null },
  deps: { portFor: (instance: string) => MessagingPort | null; now: Date },
): Promise<ActionResult<{ offerId: string }>> {
  const { entryId, date, time, depositCents } = input;
  const { now } = deps;

  const checked = await withTenant(tenantId, async (tx): Promise<ActionResult<Prepared>> => {
    const p = await prepare(tx, entryId, now);
    if (!p) return fail("NOT_FOUND");
    if (!(await slotIsFree(tx, p, date, time, now))) return fail("SLOT_TAKEN");
    if (!p.phone) return fail("NO_PHONE");
    if (p.optedOut) return fail("CLIENT_OPTED_OUT");
    return ok(p);
  });
  if (!checked.ok) return checked;
  const p = checked.data;

  const [t] = await getDb().select({ instance: tenants.whatsappInstance }).from(tenants).where(eq(tenants.id, tenantId));
  const port = t?.instance ? deps.portFor(t.instance) : null;
  if (!port) return fail("WHATSAPP_OFFLINE");

  const body = offerText({ clientName: p.clientName, date, time, service: p.service, depositCents });
  let externalId: string | null;
  try {
    externalId = (await port.sendText(p.phone!, body)).id;
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "waitlist_offer_send_failed", entry: entryId, reason: sendFailReason(e) }));
    if (e instanceof MessagingOfflineError) return fail("WHATSAPP_OFFLINE");
    if (e instanceof MessagingRejectedError) return fail("WHATSAPP_INVALID_NUMBER");
    return fail("WHATSAPP_UNAVAILABLE");
  }

  const slotStart = toInstant(date, time);
  return withTenant(tenantId, async (tx) => {
    await lockTenant(tx, tenantId);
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
      questionExternalId: externalId,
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
    await recordMessage(tx, tenantId, {
      clientId: p.clientId,
      direction: "out",
      kind: "waitlist",
      body,
      externalId,
    });
    return ok({ offerId: row.id });
  });
}
