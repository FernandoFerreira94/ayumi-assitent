import { and, count, desc, eq, gte, isNotNull, isNull, ne, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { WA_UNITS } from "@/features/billing/wa-balance";
import { loadWaTenant, paidByBubbly } from "@/features/messaging/provider";
import { loadWaBalance } from "@/features/messaging/usage";
import { appointments, clients, messages, professionals, broadcastRecipients, broadcasts } from "@/db/schema";
import { dayRange, todayStr } from "@/lib/dates";
import {
  exclusionReason,
  monthlyQuota,
  quotaView,
  validateBody,
  type Exclusion,
  type Origin,
  type QuotaView,
} from "./rules";

/** Sempre dentro de `withTenant` (RLS). Plano e papel são conferidos em `actions.ts`. */

/** Marca (ou desmarca) a autorização da cliente, com data e origem. Anonimizada ou sem telefone não autoriza. */
export async function setPromoConsent(
  tx: Tx,
  clientId: string,
  on: boolean,
  source: Origin,
  now = new Date(),
): Promise<"ok" | "not_found" | "no_phone"> {
  const [c] = await tx
    .select({ phone: clients.phoneE164, anonymizedAt: clients.anonymizedAt, consentAt: clients.promoConsentAt })
    .from(clients)
    .where(eq(clients.id, clientId));
  if (!c || c.anonymizedAt) return "not_found";
  if (!on) {
    await tx.update(clients).set({ promoConsentAt: null, promoConsentSource: null }).where(eq(clients.id, clientId));
    return "ok";
  }
  if (!c.phone || c.phone.startsWith("anon:")) return "no_phone";
  // Autorizar de novo não troca a data nem a origem do registro original
  if (!c.consentAt)
    await tx.update(clients).set({ promoConsentAt: now, promoConsentSource: source }).where(eq(clients.id, clientId));
  return "ok";
}

/** Primeiro instante do mês (Brasília) em que `now` cai. */
export function monthStart(now: Date): Date {
  return dayRange(`${todayStr(now).slice(0, 7)}-01`)[0];
}

/** Mensagens que o sistema mandou no mês (conta da franquia); a conversa da dona pelo celular não entra. */
export async function usedThisMonth(tx: Tx, now = new Date()): Promise<number> {
  const [r] = await tx
    .select({ n: count() })
    .from(messages)
    .where(and(eq(messages.direction, "out"), ne(messages.kind, "phone"), gte(messages.createdAt, monthStart(now))));
  return r?.n ?? 0;
}

export async function quotaLimit(tx: Tx): Promise<number> {
  const [r] = await tx.select({ n: count() }).from(professionals).where(eq(professionals.active, true));
  return monthlyQuota(r?.n ?? 0);
}

/**
 * De onde sai a divulgação do salão: do saldo único quando a Bubbly paga o WhatsApp (cada promoção pesa como
 * marketing); senão da franquia por profissional, uma por cliente.
 */
export async function broadcastQuota(tx: Tx, tenantId: string, now: Date) {
  const wa = await loadWaTenant(tx, tenantId);
  if (wa && paidByBubbly(wa.provider)) {
    const { balance } = await loadWaBalance(tenantId, now);
    return { limit: balance.limit, used: balance.used, unitsEach: WA_UNITS.marketing };
  }
  return { limit: await quotaLimit(tx), used: await usedThisMonth(tx, now), unitsEach: 1 };
}

export type Recipient = { clientId: string; name: string };

/** Quem entra: autorizou, não respondeu SAIR, tem telefone. Das que mais usam o salão para as que menos usam. */
export async function listRecipients(tx: Tx): Promise<Recipient[]> {
  const visits = sql<number>`(select count(*) from ${appointments} a where a.client_id = ${clients.id} and a.status = 'done')`;
  return tx
    .select({ clientId: clients.id, name: clients.name })
    .from(clients)
    .where(
      and(
        isNotNull(clients.promoConsentAt),
        isNull(clients.optedOutAt),
        isNull(clients.anonymizedAt),
        isNotNull(clients.phoneE164),
        sql`${clients.phoneE164} not like 'anon:%'`,
      ),
    )
    .orderBy(desc(visits), clients.name);
}

export type Preview = { recipients: Recipient[]; quota: QuotaView };

/** "Conferir antes de enviar": quantas recebem e se cabe na franquia do mês. */
export async function previewBroadcast(tx: Tx, tenantId: string, now = new Date()): Promise<Preview> {
  const [recipients, { limit, used, unitsEach }] = await Promise.all([
    listRecipients(tx),
    broadcastQuota(tx, tenantId, now),
  ]);
  return { recipients, quota: quotaView(limit, used, recipients.length, unitsEach) };
}

export type CreateResult =
  | { ok: true; broadcastId: string; total: number; quota: QuotaView }
  | { ok: false; reason: "invalid_body" | "no_recipients" | "over_quota" | "already_sending"; quota?: QuotaView };

/**
 * Confirma a divulgação: fixa a lista de agora e entra na fila. Uma por vez (a dona cancela a aberta antes de criar
 * outra). Não cabe na franquia = não cria (compra de pacote vem depois).
 */
export async function createBroadcast(
  tx: Tx,
  tenantId: string,
  rawBody: string,
  now = new Date(),
): Promise<CreateResult> {
  const body = validateBody(rawBody);
  if (!body) return { ok: false, reason: "invalid_body" };
  // Trava a linha do estúdio: dois toques em "Enviar" não criam duas divulgações
  await tx.execute(sql`select 1 from tenants where id = ${tenantId} for update`);
  const [open] = await tx
    .select({ id: broadcasts.id })
    .from(broadcasts)
    .where(eq(broadcasts.status, "sending"))
    .limit(1);
  if (open) return { ok: false, reason: "already_sending" };
  const { recipients, quota } = await previewBroadcast(tx, tenantId, now);
  if (!recipients.length) return { ok: false, reason: "no_recipients", quota };
  if (!quota.fits) return { ok: false, reason: "over_quota", quota };
  const [p] = await tx
    .insert(broadcasts)
    .values({ tenantId, body, total: recipients.length })
    .returning({ id: broadcasts.id });
  await tx
    .insert(broadcastRecipients)
    .values(recipients.map((r, i) => ({ tenantId, broadcastId: p.id, clientId: r.clientId, position: i })));
  return { ok: true, broadcastId: p.id, total: recipients.length, quota };
}

/** Cancela o que ainda não saiu; o que já foi enviado fica como está. */
export async function cancelBroadcast(tx: Tx, broadcastId: string): Promise<"cancelled" | "not_open"> {
  const r = await tx
    .update(broadcasts)
    .set({ status: "cancelled" })
    .where(and(eq(broadcasts.id, broadcastId), eq(broadcasts.status, "sending")))
    .returning({ id: broadcasts.id });
  if (!r.length) return "not_open";
  await tx
    .update(broadcastRecipients)
    .set({ status: "cancelled" })
    .where(and(eq(broadcastRecipients.broadcastId, broadcastId), eq(broadcastRecipients.status, "pending")));
  return "cancelled";
}

/** Motivo de uma cliente não estar na lista; null = está (ou não existe neste estúdio). */
export async function whyNotListed(tx: Tx, clientId: string): Promise<Exclusion | null | "not_found"> {
  const [c] = await tx
    .select({
      phoneE164: clients.phoneE164,
      anonymizedAt: clients.anonymizedAt,
      optedOutAt: clients.optedOutAt,
      promoConsentAt: clients.promoConsentAt,
    })
    .from(clients)
    .where(eq(clients.id, clientId));
  return c ? exclusionReason(c) : "not_found";
}
