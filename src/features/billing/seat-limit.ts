import { entitlementsFor } from "./entitlements";
import type { PlanId } from "./plans";

export type SeatFacts = {
  plan: "individual" | "empresa";
  /** Assinatura que vale agora; null enquanto a conta usa o plano de graça. */
  live: { planId: PlanId; pendingPlanId: PlanId | null } | null;
};

/**
 * Quantas profissionais ativas o plano comporta. Sem assinatura, o Empresa vale pela maior faixa.
 * Com troca para um plano menor agendada, já vale o menor: senão a conta encheria vagas que vai perder.
 */
export function seatLimit({ plan, live }: SeatFacts): number {
  const seats = (id: PlanId) => entitlementsFor(id, false).seats;
  if (!live) return seats(plan === "empresa" ? "empresa_7_10" : "individual");
  return live.pendingPlanId ? Math.min(seats(live.planId), seats(live.pendingPlanId)) : seats(live.planId);
}
