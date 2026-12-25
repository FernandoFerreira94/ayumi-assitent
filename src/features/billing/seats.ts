import "server-only";
import { count, eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { professionals, tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { seatLimit } from "./seat-limit";
import { liveSubscription, loadSubscriptions } from "./view";

export async function countActiveProfessionals(tx: Tx): Promise<number> {
  const [row] = await tx.select({ n: count() }).from(professionals).where(eq(professionals.active, true));
  return row?.n ?? 0;
}

/** Trava a linha do salão até o fim da transação: quem mexe em vagas ou no plano espera a vez. */
export async function lockTenantPlan(tx: Tx, tenantId: string): Promise<"individual" | "empresa"> {
  const [t] = await tx.select({ plan: tenants.plan }).from(tenants).where(eq(tenants.id, tenantId)).for("update");
  return t?.plan ?? "individual";
}

/**
 * Ponto único do limite de pessoas: criar ou reativar profissional passa por aqui, na mesma transação da escrita.
 * Quem já passou do limite continua com a equipe que tem; só não adiciona.
 */
export async function assertSeatAvailable(tx: Tx, tenantId: string): Promise<ActionResult> {
  const plan = await lockTenantPlan(tx, tenantId);
  const subs = await loadSubscriptions(tx, tenantId);
  const live = liveSubscription(subs);
  const facts = {
    plan,
    live: live ? { planId: live.planId, pendingPlanId: live.pendingChange?.planId ?? null } : null,
  };
  // Sem preapproval não existe link para autorizar; vencida ou cancelada já saiu de `pending`
  const pending = subs.find((s) => s.status === "pending" && s.mpPreapprovalId)?.planId;
  const team = await countActiveProfessionals(tx);
  const current = seatLimit(facts);
  if (team >= current) return fail("BILLING_SEATS_FULL", String(current));
  const limit = seatLimit({ ...facts, pending });
  return team < limit ? ok() : fail("BILLING_SEATS_PENDING", String(limit));
}
