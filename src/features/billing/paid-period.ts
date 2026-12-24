import { and, desc, eq } from "drizzle-orm";
import type { getDb } from "@/db/client";
import { billingPayments, billingSubscriptions } from "@/db/schema";
import { paidPeriodEnd } from "./first-charge";

/** Lê as canceladas e os pagamentos do estabelecimento para `paidPeriodEnd`; a mesma leitura da tela e da ativação. */
export async function loadPaidPeriod(q: Pick<ReturnType<typeof getDb>, "select">, tenantId: string, now: Date) {
  const canceled = await q
    .select({
      id: billingSubscriptions.id,
      status: billingSubscriptions.status,
      currentPeriodEnd: billingSubscriptions.currentPeriodEnd,
    })
    .from(billingSubscriptions)
    .where(and(eq(billingSubscriptions.tenantId, tenantId), eq(billingSubscriptions.status, "canceled")));
  if (!canceled.length) return null;
  const payments = await q
    .select({ subscriptionId: billingPayments.subscriptionId, status: billingPayments.status })
    .from(billingPayments)
    .where(eq(billingPayments.tenantId, tenantId))
    .orderBy(desc(billingPayments.createdAt));
  return paidPeriodEnd(canceled, payments, now);
}
