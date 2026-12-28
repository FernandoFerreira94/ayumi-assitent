import "server-only";
import { and, count, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { professionals, tenants } from "@/db/schema";
import { rememberPlan } from "@/features/billing/plan-before";

type Db = ReturnType<typeof getDb>;

/**
 * Troca direta de `tenants.plan`, só do admin. Fora daqui, só o pagamento confirmado (billing/apply.ts#syncAccountPlan)
 * muda o plano; travado por tests/unit/account-plan-writers.test.ts. Voltar ao Individual com 2 ou mais ativas é recusado, sem desativar ninguém.
 */
export async function setAccountPlan(
  db: Db,
  tenantId: string,
  plan: "individual" | "empresa",
): Promise<"ok" | "not_found" | "team"> {
  return db.transaction(async (tx) => {
    // Mesma trava de quem cria profissional: a equipe não cresce entre a contagem e a troca
    const [t] = await tx.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, tenantId)).for("update");
    if (!t) return "not_found";
    if (plan === "individual") {
      const [row] = await tx
        .select({ n: count() })
        .from(professionals)
        .where(and(eq(professionals.tenantId, tenantId), eq(professionals.active, true)));
      if ((row?.n ?? 0) > 1) return "team";
    }
    await rememberPlan(tx, tenantId);
    await tx.update(tenants).set({ plan }).where(eq(tenants.id, tenantId));
    return "ok";
  });
}
