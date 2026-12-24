import data from "./plans.json";

export type BillingInterval = "month" | "year";
export type PaymentMethod = "card" | "pix";
export type PlanId = "individual" | "empresa_2_3" | "empresa_4_6" | "empresa_7_10";
export type AutoAgenda = { monthCents: number; yearCents: number };
export type Plan = {
  id: PlanId;
  kind: "individual" | "empresa";
  name: string;
  description: string;
  monthCents: number;
  yearCents: number;
  /** O site mostra "em breve" quando false. */
  available: boolean;
  /** O app deixa assinar quando true. */
  sellable: boolean;
};
export type Pack = { messages: number; cents: number };

// Preços vivem só no plans.json (valores em centavos inteiros).
const raw = data.plans as ReadonlyArray<Plan & { autoAgenda: AutoAgenda }>;

export const PLANS: readonly Plan[] = raw.map((p) => ({
  id: p.id,
  kind: p.kind,
  name: p.name,
  description: p.description,
  monthCents: p.monthCents,
  yearCents: p.yearCents,
  available: p.available,
  sellable: p.sellable,
}));

const AUTO_AGENDA: Readonly<Record<string, AutoAgenda>> = Object.fromEntries(
  raw.map((p) => [p.id, p.autoAgenda]),
);

export const AUTO_AGENDA_AVAILABLE: boolean = data.autoAgendaAvailable;
export const PACKS: readonly Pack[] = data.packs;
export const EXTRA_PROFESSIONAL_CENTS: number = data.extraProfessionalCents;
export const LAUNCH_FREE: boolean = data.launchFree;
/** Preço de tabela = cartão; Pix paga 5% a menos. */
export const PIX_DISCOUNT_PERCENT: number = data.pixDiscountPercent;

export function autoAgendaFor(planId: PlanId): AutoAgenda {
  return AUTO_AGENDA[planId];
}

// O desconto Pix vale só para assinatura (plano base e Agenda automática).
// PACKS e EXTRA_PROFESSIONAL_CENTS ficam de fora de propósito: são compras
// avulsas/adicionais e não passam por esta função. Aritmética inteira e
// arredondamento do preço final para baixo, para nunca cobrar centavo a mais.
function applyMethod(cents: number, method: PaymentMethod): number {
  return method === "pix" ? Math.floor((cents * (100 - PIX_DISCOUNT_PERCENT)) / 100) : cents;
}

export function autoAgendaPriceCents(
  planId: PlanId,
  interval: BillingInterval,
  method: PaymentMethod = "card",
): number {
  const a = autoAgendaFor(planId);
  return applyMethod(interval === "year" ? a.yearCents : a.monthCents, method);
}

export function getPlan(id: string): Plan | null {
  return PLANS.find((p) => p.id === id) ?? null;
}

export function priceCents(
  plan: Plan,
  interval: BillingInterval,
  method: PaymentMethod = "card",
): number {
  return applyMethod(interval === "year" ? plan.yearCents : plan.monthCents, method);
}

export function monthlyEquivalentCents(
  plan: Plan,
  interval: BillingInterval,
  method: PaymentMethod = "card",
): number {
  const cents = priceCents(plan, interval, method);
  return interval === "year" ? Math.round(cents / 12) : cents;
}

/** Total da assinatura como o servidor vai cobrar: faixa mais Agenda automática (sempre do plans.json). */
export function totalCents(plan: Plan, interval: BillingInterval, autoAgenda: boolean): number {
  return priceCents(plan, interval) + (autoAgenda ? autoAgendaPriceCents(plan.id, interval) : 0);
}
