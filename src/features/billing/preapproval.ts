import "server-only";
import { eq } from "drizzle-orm";
import type { getDb } from "@/db/client";
import { billingSubscriptions } from "@/db/schema";
import { MpApiError, type BillingGateway, type MpPreapproval } from "./gateway";

/**
 * Passos para vencer uma assinatura sem deixar link pagável solto, usados pelo checkout, pelo cancelar e pelo
 * `billing-sync`: ler no MP, cancelar com confirmação e só então vencer a linha.
 */

/** A preapproval como está no MP; null = ele não a conhece. */
export async function readLink(gw: BillingGateway, id: string): Promise<MpPreapproval | null> {
  try {
    return await gw.getPreapproval(id);
  } catch (e) {
    if (e instanceof MpApiError && e.status === 404) return null;
    throw e;
  }
}

/** Cancela e confirma: qualquer falha sobe. 404 = o MP não a conhece mais. */
export async function cancelOrThrow(gw: BillingGateway, id: string): Promise<void> {
  try {
    await gw.cancelPreapproval(id);
  } catch (e) {
    if (!(e instanceof MpApiError && e.status === 404)) throw e;
  }
}

export async function expireRow(q: Pick<ReturnType<typeof getDb>, "update">, id: string, now: Date): Promise<void> {
  await q
    .update(billingSubscriptions)
    .set({ status: "expired", nextPaymentAt: null, updatedAt: now })
    .where(eq(billingSubscriptions.id, id));
}
