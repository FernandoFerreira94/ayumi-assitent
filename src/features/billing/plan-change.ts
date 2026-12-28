import { entitlementsFor } from "./entitlements";
import type { PlanId } from "./plans";

/** Plano da conta num texto só: a faixa assinada ou, sem assinatura valendo, o tipo da conta. */
export const PLAN_KEYS = [
  "gratis:individual",
  "gratis:empresa",
  "individual",
  "empresa_2_3",
  "empresa_4_6",
  "empresa_7_10",
] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];

export type PlanNotice = {
  key: PlanKey;
  kind: "gained" | "lost";
  title: string;
  news: string[];
  lost: string[];
  keeps: string[];
};

export type PlanFacts = {
  /** Tem a Agenda automática, que hoje só funciona no Individual. */
  agenda: boolean;
  /** Envio pelo WhatsApp oficial pago pela Bubbly: só nele existe franquia de mensagens. */
  officialWhatsapp: boolean;
};

// Listas completas do aviso; o resumo de Meu plano é o INCLUDES (ui/PlanDetailSheet). Sem preço e sem citar o
// Mercado Pago: o mesmo texto aparece nos apps das lojas.
const INDIVIDUAL = [
  "Agenda, calendário e horários livres",
  "Lembretes e avisos no WhatsApp",
  "IA que lê as respostas dos clientes",
  "Link para o cliente agendar sozinho",
  "Sinal e pagamento dos clientes",
  "Clientes, pacotes e promoções",
  "Financeiro, despesas e produtos",
  "Google Agenda e Calendário do iPhone",
];
const TEAM = [
  "Uma agenda para cada profissional",
  "Acesso próprio para gerente, recepção e profissionais",
  "Comissão e fechamento da equipe",
  "Gestão com os números de cada profissional",
];

const isPlanKey = (v: string | null): v is PlanKey => PLAN_KEYS.includes(v as PlanKey);
const isTeam = (key: PlanKey) => key !== "individual" && key !== "gratis:individual";
const isPaid = (key: PlanKey): key is PlanId => !key.startsWith("gratis:");
/** Sem assinatura, o Empresa vale pela maior faixa (mesma regra de seat-limit.ts). */
const limits = (key: PlanKey) => entitlementsFor(isPaid(key) ? key : isTeam(key) ? "empresa_7_10" : "individual", false);

const people = (key: PlanKey) => `Equipe de até ${limits(key).seats} pessoas`;
const count = (key: PlanKey) => limits(key).msgFranchise.toLocaleString("pt-BR");
const messages = (key: PlanKey) =>
  isPaid(key) ? `${count(key)} mensagens por mês no WhatsApp oficial` : "Mensagens pelo WhatsApp oficial";

/** O que mudou de `before` para `now`; null quando não há troca de plano a contar. */
export function planNotice(before: string | null, now: PlanKey, facts: PlanFacts): PlanNotice | null {
  if (!isPlanKey(before) || before === now) return null;
  const team = isTeam(now);
  const sized = (key: PlanKey) => [people(key), ...(facts.officialWhatsapp ? [messages(key)] : [])];
  const base = { key: now, title: `Seu plano agora é o ${team ? "Empresa" : "Individual"}`, news: [], lost: [], keeps: [] };

  if (isTeam(before) !== team) {
    return team
      ? {
          ...base,
          kind: "gained",
          news: [...sized(now), ...TEAM],
          lost: facts.agenda ? ["Agenda automática (por enquanto, só no Individual)"] : [],
          keeps: INDIVIDUAL,
        }
      : { ...base, kind: "lost", lost: [...sized(before), ...TEAM], keeps: INDIVIDUAL };
  }
  // Assinatura que acabou não é troca de plano: tem telas próprias
  if (!isPaid(now)) return null;
  if (!isPaid(before)) return { ...base, kind: "gained", news: team ? [...sized(now), ...TEAM, ...INDIVIDUAL] : INDIVIDUAL };

  const keeps = [...TEAM, ...INDIVIDUAL];
  if (limits(now).seats > limits(before).seats) return { ...base, kind: "gained", news: sized(now), keeps };
  return {
    ...base,
    kind: "lost",
    lost: [
      `${people(before)} (agora são até ${limits(now).seats})`,
      ...(facts.officialWhatsapp ? [`${messages(before)} (agora são ${count(now)})`] : []),
    ],
    keeps,
  };
}
