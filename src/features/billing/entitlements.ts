import type { PlanId } from "./plans";

export type Entitlements = {
  seats: number;
  msgFranchise: number;
  aiConversations: number;
  aiMsgsPerConversation: number;
  autoAgenda: boolean;
};
export type UsageState = "ok" | "warn80" | "capped";

// Decisão 07/12: franquia e teto da IA são por vaga, agrupados pela faixa do plano.
// Fica aqui (e não no plans.json) porque não é preço. Nada chama isto para bloquear:
// o enforcement fica atrás de BILLING_ENFORCE (desligado).
const MSGS_PER_SEAT = 400;
const AI_CONVERSATIONS_PER_SEAT = 70;
const AI_CONVERSATIONS_INDIVIDUAL = 150;
const AI_MSGS_PER_CONVERSATION = 5;
const WARN_RATIO = 0.8;

// Vagas = topo da faixa: entrar mais gente dentro da faixa não muda nada.
const SEATS: Readonly<Record<PlanId, number>> = {
  individual: 1,
  empresa_2_3: 3,
  empresa_4_6: 6,
  empresa_7_10: 10,
};

export function entitlementsFor(planId: PlanId, withAutoAgenda: boolean): Entitlements {
  const seats = SEATS[planId];
  const individual = planId === "individual";
  return {
    seats,
    // Individual usa o WhatsApp próprio: sem franquia de mensagens.
    msgFranchise: individual ? Infinity : seats * MSGS_PER_SEAT,
    aiConversations: individual ? AI_CONVERSATIONS_INDIVIDUAL : seats * AI_CONVERSATIONS_PER_SEAT,
    aiMsgsPerConversation: AI_MSGS_PER_CONVERSATION,
    autoAgenda: withAutoAgenda,
  };
}

export function usageState(used: number, franchise: number): UsageState {
  if (used >= franchise) return "capped";
  if (used >= franchise * WARN_RATIO) return "warn80";
  return "ok";
}
