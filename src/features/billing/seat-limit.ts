import { entitlementsFor } from "./entitlements";
import type { PlanId } from "./plans";

export type SeatFacts = {
  plan: "individual" | "empresa";
  /** Assinatura que vale agora; null enquanto a conta usa o plano de graça. */
  live: { planId: PlanId; pendingPlanId: PlanId | null } | null;
  /** Plano de um link de pagamento que ainda dá para autorizar. */
  pending?: PlanId | null;
};

/**
 * Quantas profissionais ativas o plano comporta. Sem assinatura, o Empresa vale pela maior faixa.
 * Com troca para um plano menor agendada, já vale o menor: senão a conta encheria vagas que vai perder.
 * O mesmo com o link pendente: autorizado depois, ele ativaria um plano que a equipe já não caberia.
 */
export function seatLimit({ plan, live, pending }: SeatFacts): number {
  const seats = (id: PlanId) => entitlementsFor(id, false).seats;
  const ids = live ? [live.planId, live.pendingPlanId, pending] : [plan === "empresa" ? "empresa_7_10" : "individual", pending];
  return Math.min(...ids.filter((id): id is PlanId => !!id).map(seats));
}
