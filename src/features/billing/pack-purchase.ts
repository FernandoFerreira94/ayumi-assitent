// Compra de pacote de mensagens: um pagamento único, aplicado por uma função idempotente que o webhook,
// a volta à tela e o worker chamam. Quem decide é o que a API do MP devolveu, nunca o navegador.
import "server-only";
import { and, asc, count, desc, eq, gt, gte, lt, sql } from "drizzle-orm";
import type { getDb } from "@/db/client";
import { billingMessagePacks } from "@/db/schema";
import type { ErrorCode } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import type { BillingGateway, MpPackPayment, PackMethod } from "./gateway";
import { packValidUntil, type MessagePack } from "./packs";
import { billingCollectorId } from "./receiver";

type Db = ReturnType<typeof getDb>;

export type PackApplied = "approved" | "refunded" | "unchanged" | "ignored";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOUR_MS = 3_600_000;
const LINK_TTL_MS = 24 * HOUR_MS;
/** Menor que a validade do link: ninguém é mandado a um link prestes a vencer. */
const REUSE_MS = 23 * HOUR_MS;
const MAX_STARTS_PER_HOUR = 5;
const SYNC_MIN_AGE_MS = 2 * 60_000; // dá tempo ao aviso normal chegar antes
const SYNC_CANCEL_MS = 48 * HOUR_MS;
const BATCH = 200;

/**
 * Aplica um pagamento do MP à compra apontada por `externalReference`, com a linha travada: o mesmo aviso
 * repetido, ou dois caminhos ao mesmo tempo, dão um pacote só. Recusado e pendente não mudam a linha, que
 * aceita nova tentativa; só `refunded` é final.
 */
export async function applyPackPayment(
  db: Db,
  p: MpPackPayment,
  collector: string | null,
): Promise<{ applied: PackApplied; tenantId?: string }> {
  const ref = p.externalReference;
  // Os pagamentos das assinaturas chegam no mesmo tópico, com outra referência
  if (!ref || !UUID.test(ref)) return { applied: "ignored" };

  return db.transaction(async (tx): Promise<{ applied: PackApplied; tenantId?: string }> => {
    const [row] = await tx.select().from(billingMessagePacks).where(eq(billingMessagePacks.id, ref)).for("update");
    if (!row) return { applied: "ignored" };
    const { tenantId } = row;

    if (p.amountCents !== row.amountCents || p.currency !== "BRL" || (collector !== null && p.collectorId !== collector)) {
      log("warn", "billing_pack_mismatch", { packRowId: row.id });
      return { applied: "ignored", tenantId };
    }

    const otherPayment = row.mpPaymentId !== null && row.mpPaymentId !== p.id;
    const set = (values: Partial<typeof billingMessagePacks.$inferInsert>) =>
      tx.update(billingMessagePacks).set(values).where(eq(billingMessagePacks.id, row.id));

    if (p.status === "approved") {
      if (row.status === "approved" || row.status === "refunded") {
        // Dinheiro que entrou sem virar pacote: alguém precisa devolver no painel do MP
        if (otherPayment) log("error", "billing_pack_double_payment", { packRowId: row.id, paymentId: p.id });
        return { applied: "unchanged", tenantId };
      }
      const paidAt = p.approvedAt ?? new Date();
      await set({ status: "approved", mpPaymentId: p.id, paidAt, validUntil: packValidUntil(paidAt) });
      return { applied: "approved", tenantId };
    }

    // Contestação do cartão conta como reembolso
    if (p.status === "refunded" || p.status === "charged_back") {
      if (row.status === "refunded" || otherPayment) return { applied: "unchanged", tenantId };
      await set({ status: "refunded", mpPaymentId: p.id });
      return { applied: "refunded", tenantId };
    }

    return { applied: "unchanged", tenantId };
  });
}

const appBase = () => process.env.BETTER_AUTH_URL?.replace(/\/$/, "") || null;

/**
 * Link do Mercado Pago para a compra. Um lock por salão serializa duplo clique e duas abas; ele é solto
 * antes da chamada externa. A linha fica gravada mesmo se o MP falhar, e o novo clique a reaproveita
 * (mesmo id como chave de idempotência e mesmo vencimento).
 */
export async function openPackCheckout(
  db: Db,
  gw: BillingGateway,
  i: { tenantId: string; pack: MessagePack; method: PackMethod },
  now: Date,
): Promise<{ url: string } | { code: ErrorCode }> {
  const base = appBase();
  if (!base) return { code: "BILLING_UNAVAILABLE" };

  const row = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`billing-pack:${i.tenantId}`}))`);
    const [pending] = await tx
      .select()
      .from(billingMessagePacks)
      .where(
        and(
          eq(billingMessagePacks.tenantId, i.tenantId),
          eq(billingMessagePacks.status, "pending"),
          eq(billingMessagePacks.packId, i.pack.id),
          eq(billingMessagePacks.method, i.method),
          // Preço que mudou no plans.json não reaproveita o link antigo
          eq(billingMessagePacks.amountCents, i.pack.cents),
          gt(billingMessagePacks.createdAt, new Date(now.getTime() - REUSE_MS)),
        ),
      )
      .orderBy(desc(billingMessagePacks.createdAt))
      .limit(1);
    if (pending) return pending;

    const [{ n }] = await tx
      .select({ n: count() })
      .from(billingMessagePacks)
      .where(
        and(eq(billingMessagePacks.tenantId, i.tenantId), gte(billingMessagePacks.createdAt, new Date(now.getTime() - HOUR_MS))),
      );
    if (n >= MAX_STARTS_PER_HOUR) return null;
    const [created] = await tx
      .insert(billingMessagePacks)
      .values({
        tenantId: i.tenantId,
        packId: i.pack.id,
        messages: i.pack.messages,
        amountCents: i.pack.cents,
        method: i.method,
        status: "pending",
        createdAt: now,
      })
      .returning();
    return created;
  });
  if (!row) return { code: "WA_PACK_RATE_LIMITED" };
  if (row.checkoutUrl) return { url: row.checkoutUrl };

  try {
    const screen = `${base}/ajustes/whatsapp`;
    const { url } = await gw.createPackCheckout({
      packRowId: row.id,
      title: `Bubbly: pacote de ${row.messages} mensagens`,
      amountCents: row.amountCents,
      method: i.method,
      returnUrl: `${screen}?comprou=1`,
      failureUrl: screen,
      notificationUrl: `${base}/api/billing/mercadopago?source_news=webhooks`,
      expiresAt: new Date(row.createdAt.getTime() + LINK_TTL_MS),
    });
    // Dois cliques que chamaram o MP juntos devolvem o mesmo link: vale o primeiro gravado
    const [saved] = await db
      .update(billingMessagePacks)
      .set({ checkoutUrl: sql`coalesce(${billingMessagePacks.checkoutUrl}, ${url})` })
      .where(eq(billingMessagePacks.id, row.id))
      .returning({ url: billingMessagePacks.checkoutUrl });
    return { url: saved?.url ?? url };
  } catch (e) {
    // Sem corpo do MP no log
    log("warn", "billing_pack_checkout_failed", errCode(e));
    return { code: "BILLING_UNAVAILABLE" };
  }
}

/**
 * Procura no MP o pagamento das compras pendentes (aviso perdido, ou a volta à tela antes do aviso).
 * Sem aprovado depois de 48 h a compra vira `cancelled`, o que um pagamento atrasado ainda desfaz.
 * Falha numa compra não para as outras.
 */
export async function syncPendingPacks(
  db: Db,
  gw: BillingGateway,
  now: Date,
  tenantId?: string,
): Promise<{ checked: number; approved: number; failed: number }> {
  const rows = await db
    .select({ id: billingMessagePacks.id, createdAt: billingMessagePacks.createdAt })
    .from(billingMessagePacks)
    .where(
      and(
        eq(billingMessagePacks.status, "pending"),
        // O próprio salão pedindo não espera a idade mínima
        tenantId
          ? eq(billingMessagePacks.tenantId, tenantId)
          : lt(billingMessagePacks.createdAt, new Date(now.getTime() - SYNC_MIN_AGE_MS)),
      ),
    )
    .orderBy(asc(billingMessagePacks.createdAt))
    .limit(BATCH);
  if (rows.length === 0) return { checked: 0, approved: 0, failed: 0 };

  const collector = await billingCollectorId();
  let approved = 0;
  let failed = 0;
  for (const r of rows) {
    try {
      // Todos os aprovados, do mais antigo ao mais novo: o primeiro vale e os demais vão para o log
      const paid = (await gw.findPayments(r.id))
        .filter((p) => p.status === "approved" && p.externalReference === r.id)
        .reverse();
      let done = false;
      for (const p of paid) done = (await applyPackPayment(db, p, collector)).applied === "approved" || done;
      if (done) approved++;
      else if (r.createdAt.getTime() <= now.getTime() - SYNC_CANCEL_MS) {
        await db
          .update(billingMessagePacks)
          .set({ status: "cancelled" })
          // O webhook pode ter aprovado enquanto a API respondia
          .where(and(eq(billingMessagePacks.id, r.id), eq(billingMessagePacks.status, "pending")));
      }
    } catch (e) {
      failed++;
      log("warn", "billing_pack_sync_failed", errCode(e));
    }
  }
  return { checked: rows.length, approved, failed };
}
