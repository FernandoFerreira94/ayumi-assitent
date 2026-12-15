// Serviços vistos por profissional. `servicesForProfessional` é contrato das telas de Calendário e Planos.
import { asc, eq, type InferSelectModel } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { professionals, serviceProfessionals, services } from "@/db/schema";
import { effectiveFor, whoDoes, type ProLite, type ServiceLink } from "./by-professional";
import { listBookable } from "./core";

export type ServiceForPro = Pick<
  InferSelectModel<typeof services>,
  "id" | "name" | "priceCents" | "durationMin" | "bufferMin" | "color" | "priceFrom"
> & { ownedByProfessional: boolean };

/** Todas as profissionais do salão (inativas também) e todas as ligações. */
export async function loadServiceTeam(tx: Tx): Promise<{ pros: ProLite[]; links: ServiceLink[] }> {
  const rows = await tx
    .select({
      id: professionals.id,
      name: professionals.displayName,
      color: professionals.color,
      bond: professionals.bond,
      active: professionals.active,
    })
    .from(professionals)
    .orderBy(asc(professionals.position), asc(professionals.displayName));
  const links = await tx
    .select({
      serviceId: serviceProfessionals.serviceId,
      professionalId: serviceProfessionals.professionalId,
      priceCents: serviceProfessionals.priceCents,
      durationMin: serviceProfessionals.durationMin,
    })
    .from(serviceProfessionals);
  return { pros: rows.map((p) => ({ ...p, color: p.color ?? "lav" })), links };
}

/** O que ela pode atender: do estabelecimento que ela faz mais os próprios, já com o preço e o tempo dela. */
export async function servicesForProfessional(tx: Tx, professionalId: string): Promise<ServiceForPro[]> {
  const [me] = await tx
    .select({ active: professionals.active })
    .from(professionals)
    .where(eq(professionals.id, professionalId));
  if (!me?.active) return [];
  const { pros, links } = await loadServiceTeam(tx);
  const catalog = await listBookable(tx);
  return catalog
    .filter((s) => whoDoes(s, links, pros).some((p) => p.id === professionalId))
    .map((s) => ({
      id: s.id,
      name: s.name,
      ...effectiveFor(s, links.find((l) => l.serviceId === s.id && l.professionalId === professionalId)),
      bufferMin: s.bufferMin,
      color: s.color,
      priceFrom: s.priceFrom,
      ownedByProfessional: s.ownerProfessionalId === professionalId,
    }));
}
