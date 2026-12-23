// Quantas mensagens o plano dá ao salão no mês: `allowanceFrom` é a regra pura, `loadAllowance` monta os fatos.
import "server-only";
import { and, count, eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { professionals, tenants } from "@/db/schema";
import { activeCourtesy } from "./courtesy";
import { entitlementsFor } from "./entitlements";
import { billingEnabled } from "./flags";
import type { PlanId } from "./plans";
import { trialInfo } from "./trial";
import { liveSubscription, loadSubscriptions, tenantInCourtesy } from "./view";

type Env = Record<string, string | undefined>;

export type WaAllowance =
  | { ok: true; franchise: number }
  | { ok: false; reason: "past_due" | "read_only" | "closed" | "individual" | "no_plan" };

export type AllowanceFacts = {
  plan: "individual" | "empresa";
  closed: boolean;
  readOnly: boolean;
  billingOn: boolean;
  courtesy: boolean;
  trialActive: boolean;
  activeProfessionals: number;
  sub: { planId: PlanId; status: "active" | "past_due" | "canceled"; periodRunning: boolean } | null;
};

/** Faixas de empresa, da menor para a maior. */
const TIERS = ["empresa_2_3", "empresa_4_6", "empresa_7_10"] as const;

const franchiseOf = (planId: PlanId): WaAllowance => ({
  ok: true,
  franchise: entitlementsFor(planId, false).msgFranchise,
});

/** Menor faixa que comporta a equipe; acima do topo, a maior. */
const tierFor = (professionals: number): PlanId =>
  TIERS.find((id) => entitlementsFor(id, false).seats >= professionals) ?? TIERS[TIERS.length - 1];

export function allowanceFrom(f: AllowanceFacts): WaAllowance {
  if (f.closed) return { ok: false, reason: "closed" };
  if (f.readOnly) return { ok: false, reason: "read_only" };

  const sub = f.sub && (f.sub.status !== "canceled" || f.sub.periodRunning) ? f.sub : null;
  // Individual usa o WhatsApp próprio e a franquia dele é infinita: nunca envia pelo saldo da Bubbly
  if (f.plan === "individual" || sub?.planId === "individual") return { ok: false, reason: "individual" };

  if (sub && sub.status !== "past_due") return franchiseOf(sub.planId);
  if (f.courtesy || !f.billingOn) return franchiseOf(sub?.planId ?? tierFor(f.activeProfessionals));
  if (sub) return { ok: false, reason: "past_due" };
  // Teste grátis: menor faixa, qualquer que seja o tamanho da equipe
  if (f.trialActive) return franchiseOf(TIERS[0]);
  return { ok: false, reason: "no_plan" };
}

export async function loadAllowance(tenantId: string, now: Date, env: Env = process.env): Promise<WaAllowance> {
  const [tenant] = await getDb()
    .select({
      plan: tenants.plan,
      closedAt: tenants.closedAt,
      readOnlySince: tenants.readOnlySince,
      trialEndsAt: tenants.trialEndsAt,
      billingTest: tenants.billingTest,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  if (!tenant) return { ok: false, reason: "no_plan" };

  const { subs, courtesy, team } = await withTenant(tenantId, async (tx) => ({
    subs: await loadSubscriptions(tx, tenantId),
    courtesy: await activeCourtesy(tx, tenantId, now),
    team: await tx
      .select({ active: count() })
      .from(professionals)
      .where(and(eq(professionals.tenantId, tenantId), eq(professionals.active, true))),
  }));
  // Assinatura `pending` não conta: quem está no teste e abriu o checkout continua no teste
  const sub = liveSubscription(subs) ?? subs.find((x) => x.status === "canceled");

  return allowanceFrom({
    plan: tenant.plan,
    closed: tenant.closedAt !== null,
    readOnly: tenant.readOnlySince !== null,
    billingOn: billingEnabled(env) || tenant.billingTest,
    // Na conta de teste a cortesia por e-mail não esconde o estado que o admin escolheu
    courtesy: courtesy !== null || (!tenant.billingTest && (await tenantInCourtesy(tenantId, env))),
    trialActive: trialInfo(tenant.trialEndsAt, now).active,
    activeProfessionals: team[0].active,
    sub: sub
      ? {
          planId: sub.planId,
          status: sub.status as "active" | "past_due" | "canceled",
          periodRunning: !!sub.currentPeriodEnd && sub.currentPeriodEnd > now,
        }
      : null,
  });
}
