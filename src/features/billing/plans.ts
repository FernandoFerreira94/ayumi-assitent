import data from "./plans.json";

export type BillingInterval = "month" | "year";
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

export function autoAgendaFor(planId: PlanId): AutoAgenda {
  return AUTO_AGENDA[planId];
}

export function getPlan(id: string): Plan | null {
  return PLANS.find((p) => p.id === id) ?? null;
}

export function priceCents(plan: Plan, interval: BillingInterval): number {
  return interval === "year" ? plan.yearCents : plan.monthCents;
}

export function monthlyEquivalentCents(plan: Plan, interval: BillingInterval): number {
  return interval === "year" ? Math.round(plan.yearCents / 12) : plan.monthCents;
}
