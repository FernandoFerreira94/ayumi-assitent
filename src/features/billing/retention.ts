import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import type { getDb } from "@/db/client";
import { billingCourtesyGrants, billingSubscriptions } from "@/db/schema";
import { errCode, log } from "@/lib/log";
import { activeCourtesy, billingLock, CourtesyError, pgCode } from "./courtesy";
import { forTransaction, type BillingGateway } from "./gateway";
import { OFFER_PERCENT, offerFor, offerPendingChange } from "./offer";

type Db = ReturnType<typeof getDb>;

/**
 * Aceitar a proposta ao cancelar: desconto na próxima mensalidade, sem pausa e sem mudar a data. Baixa o valor no MP e
 * só então grava (MP falhou: nada muda; queda no meio: o billing-sync devolve o MP ao valor da linha). A volta ao cheio
 * fica em `pending_change`. Vale uma vez por conta: o uso é uma linha `cancel_offer` de 0 dias, conferida com o lock.
 */
export async function acceptRetentionOffer(
  db: Db,
  gw: BillingGateway,
  tenantId: string,
  now: Date,
): Promise<{ nextPaymentAt: Date }> {
  const mp = await forTransaction(gw);
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(billingLock(tenantId));
      const [sub] = await tx
        .select()
        .from(billingSubscriptions)
        .where(and(eq(billingSubscriptions.tenantId, tenantId), inArray(billingSubscriptions.status, ["active", "past_due"])))
        .for("update");
      if (!sub) throw new CourtesyError("NO_SUBSCRIPTION");
      const [used] = await tx
        .select({ id: billingCourtesyGrants.id })
        .from(billingCourtesyGrants)
        .where(and(eq(billingCourtesyGrants.tenantId, tenantId), eq(billingCourtesyGrants.source, "cancel_offer")))
        .limit(1);
      if (used) throw new CourtesyError("OFFER_USED");
      const inCourtesy = !!(await activeCourtesy(tx, tenantId, now));
      const offer = offerFor(sub, { usedBefore: false, inCourtesy }, now);
      if (!offer || !sub.mpPreapprovalId) throw new CourtesyError("NOT_ELIGIBLE");

      try {
        await mp.updatePreapprovalAmount(sub.mpPreapprovalId, offer.discountedCents);
      } catch (e) {
        log("warn", "billing_offer_discount_failed", errCode(e));
        throw new CourtesyError("UNAVAILABLE");
      }

      await tx.insert(billingCourtesyGrants).values({
        tenantId,
        subscriptionId: sub.id,
        days: 0,
        source: "cancel_offer",
        reason: `Aceitou ${OFFER_PERCENT}% em uma mensalidade ao cancelar`,
        startsAt: now,
        endsAt: now,
      });
      await tx
        .update(billingSubscriptions)
        .set({ amountCents: offer.discountedCents, pendingChange: offerPendingChange(sub, now), updatedAt: now })
        .where(eq(billingSubscriptions.id, sub.id));
      return { nextPaymentAt: (sub.nextPaymentAt ?? sub.currentPeriodEnd)! };
    });
  } catch (e) {
    // Segunda oferta que passou do lock (outra instância): o índice único barra do mesmo jeito
    if (pgCode(e) === "23505") throw new CourtesyError("OFFER_USED");
    throw e;
  }
}
