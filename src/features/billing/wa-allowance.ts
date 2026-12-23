// Quantas mensagens o plano dá ao salão no mês. Regra pura: quem lê o banco monta os fatos.
import { entitlementsFor } from "./entitlements";
import type { PlanId } from "./plans";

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
