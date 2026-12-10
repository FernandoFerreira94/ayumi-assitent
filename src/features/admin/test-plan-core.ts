import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { billingCourtesyGrants, billingSubscriptions, tenants } from "@/db/schema";
import { closureDates } from "@/features/billing/closure";
import { getPlan, priceCents } from "@/features/billing/plans";
import type { TestPlanState } from "./test-plan-rules";

type Db = ReturnType<typeof getDb>;

const DAY_MS = 86_400_000;

/**
 * SQL: o estabelecimento `t` tem cobrança de verdade? Pagamento ou assinatura no Mercado Pago; ou, fora do modo de
 * teste, qualquer assinatura ou cortesia (Pix avulso não tem id de assinatura). O teste nunca apaga isso.
 */
export const hasRealBilling = sql`(
  exists (select 1 from billing_payments p where p.tenant_id = t.id)
  or exists (select 1 from billing_subscriptions s where s.tenant_id = t.id and s.mp_preapproval_id is not null)
  or (not t.billing_test and (
    exists (select 1 from billing_subscriptions s where s.tenant_id = t.id)
    or exists (select 1 from billing_courtesy_grants g where g.tenant_id = t.id)))
)`;

/**
 * Põe a conta num estado de teste, sem Mercado Pago. Sempre recomeça do zero (uma assinatura falsa, no máximo).
 * "off" desfaz o teste; numa conta que nunca foi de teste não faz nada.
 */
export async function setTestPlan(
  db: Db,
  tenantId: string,
  state: TestPlanState,
  now: Date,
): Promise<"ok" | "not_found" | "real_subscription"> {
  return db.transaction(async (tx) => {
    // Mesmo lock da cortesia: não cruza com outra mudança de cobrança do estabelecimento
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`billing:${tenantId}`}))`);
    const [t] = Array.from(
      await tx.execute<{ test: boolean; real: boolean }>(
        sql`select t.billing_test as test, ${hasRealBilling} as real from tenants t where t.id = ${tenantId} for update`,
      ),
    );
    if (!t) return "not_found";
    if (state === "off" && !t.test) return "ok";
    if (t.real) {
      if (state !== "off") return "real_subscription";
      // Ganhou cobrança de verdade durante o teste: desfaz o bloqueio de teste e desmarca, sem apagar nada
      await tx
        .update(tenants)
        .set({ billingTest: false, readOnlySince: null, purgeAt: null, purgeWarnedAt: null, closedAt: null })
        .where(eq(tenants.id, tenantId));
      return "ok";
    }

    await tx.delete(billingCourtesyGrants).where(eq(billingCourtesyGrants.tenantId, tenantId));
    await tx.delete(billingSubscriptions).where(eq(billingSubscriptions.tenantId, tenantId));

    const readOnly = state === "read_only" ? closureDates(new Date(now.getTime() - DAY_MS)) : null;
    await tx
      .update(tenants)
      .set({
        billingTest: state !== "off",
        readOnlySince: readOnly?.readOnlyFrom ?? null,
        purgeAt: readOnly?.purgeAt ?? null,
        purgeWarnedAt: null,
        closedAt: state === "closed" ? now : null,
      })
      .where(eq(tenants.id, tenantId));

    const plan = getPlan(state === "read_only" ? "individual" : state);
    if (!plan) return "ok"; // "off" e "closed" ficam sem assinatura
    const periodEnd = new Date(now.getTime() + (readOnly ? -DAY_MS : 30 * DAY_MS));
    await tx.insert(billingSubscriptions).values({
      tenantId,
      planId: plan.id,
      interval: "month",
      status: readOnly ? "canceled" : "active",
      amountCents: priceCents(plan, "month"),
      currentPeriodEnd: periodEnd,
      nextPaymentAt: readOnly ? null : periodEnd,
      canceledAt: readOnly ? periodEnd : null,
    });
    return "ok";
  });
}
