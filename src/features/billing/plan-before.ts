import { sql } from "drizzle-orm";
import type { Tx } from "@/db/client";

/**
 * SQL: a `PlanKey` de agora do estabelecimento `t`. Assinatura de outro tipo que o da conta (o admin trocou por
 * cima dela) não conta: quem manda é `tenants.plan`.
 */
export const planKeySql = sql`coalesce(
  (select s.plan_id from billing_subscriptions s
    where s.tenant_id = t.id and s.status in ('active', 'past_due') and (s.plan_id = 'individual') = (t.plan = 'individual')
    limit 1),
  'gratis:' || t.plan)`;

/** Chamar antes de trocar o plano. Trocas seguidas guardam só o plano de antes da primeira que a responsável não viu. */
export async function rememberPlan(tx: Tx, tenantId: string): Promise<void> {
  await tx.execute(sql`update tenants t set plan_before = ${planKeySql} where t.id = ${tenantId} and t.plan_before is null`);
}
