import { entitlementsFor } from "./entitlements";
import { PLANS, type Plan, type PlanId } from "./plans";

export type AccountPlan = "individual" | "empresa";

/** O que está à venda, mais as faixas do Empresa para quem já está nele (a venda para os outros ainda não abriu). */
export function canBuy(plan: Plan, accountPlan: AccountPlan): boolean {
  return plan.sellable || (plan.kind === "empresa" && accountPlan === "empresa");
}

export const EMPRESA_SELLABLE = PLANS.some((p) => p.kind === "empresa" && p.sellable);

/** Recado antes do botão: sair do Empresa não tem volta enquanto ele não se vende. null = nada a avisar. */
export function leavesEmpresaWarning(accountPlan: AccountPlan, planId: PlanId, sellable = EMPRESA_SELLABLE): string | null {
  return accountPlan === "empresa" && planId === "individual" && !sellable
    ? "Sua conta passa a ser Individual. Por enquanto, não dá para voltar ao Empresa depois."
    : null;
}

/** O plano já marcado em /assinar: no Empresa, a menor faixa que comporta a equipe (ou a maior, se passou dela). */
export function suggestedPlan(accountPlan: AccountPlan, team: number): PlanId {
  if (accountPlan !== "empresa") return "individual";
  const bands = PLANS.filter((p) => p.kind === "empresa");
  return (bands.find((p) => entitlementsFor(p.id, false).seats >= team) ?? bands[bands.length - 1]!).id;
}
