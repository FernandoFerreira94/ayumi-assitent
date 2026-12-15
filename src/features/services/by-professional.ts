// Quem faz cada serviço e por quanto. Regra pura, usada pelas leituras e pelas telas.
import { can, type Actor } from "@/features/team/permissions";
import type { Bond } from "@/features/team/terms";

export type ProLite = { id: string; name: string; color: string; bond: Bond; active: boolean };
export type ServiceLink = {
  serviceId: string;
  professionalId: string;
  priceCents: number | null;
  durationMin: number | null;
};
export type ServiceLite = {
  id: string;
  priceCents: number;
  durationMin: number;
  assignAll: boolean;
  ownerProfessionalId: string | null;
};

export function whoDoes(s: ServiceLite, links: ServiceLink[], pros: ProLite[]): ProLite[] {
  if (s.ownerProfessionalId) return pros.filter((p) => p.id === s.ownerProfessionalId);
  // Quem aluga o espaço só faz os próprios, mesmo que tenha sobrado ligação antiga.
  const team = pros.filter((p) => p.active && p.bond !== "rent");
  if (s.assignAll) return team;
  const chosen = new Set(links.filter((l) => l.serviceId === s.id).map((l) => l.professionalId));
  return team.filter((p) => chosen.has(p.id));
}

/** `??` de propósito: preço 0 é cortesia, só o vazio herda do serviço. */
export function effectiveFor(s: ServiceLite, link?: ServiceLink) {
  return { priceCents: link?.priceCents ?? s.priceCents, durationMin: link?.durationMin ?? s.durationMin };
}

export function priceRange(s: ServiceLite, links: ServiceLink[], pros: ProLite[]) {
  const values = whoDoes(s, links, pros).map((p) =>
    effectiveFor(s, links.find((l) => l.serviceId === s.id && l.professionalId === p.id)),
  );
  if (!values.length) values.push(effectiveFor(s));
  const prices = values.map((v) => v.priceCents);
  const durations = values.map((v) => v.durationMin);
  return {
    minCents: Math.min(...prices),
    maxCents: Math.max(...prices),
    minDur: Math.min(...durations),
    maxDur: Math.max(...durations),
  };
}

/** Do estabelecimento: quem tem `services.manage`. Próprio: só a dona dele, e só enquanto aluga o espaço. */
export function mayEditService(actor: Actor, actorBond: Bond | null, s: { ownerProfessionalId: string | null }): boolean {
  if (!s.ownerProfessionalId) return can(actor.role, "services.manage");
  return actorBond === "rent" && actor.professionalId === s.ownerProfessionalId;
}
