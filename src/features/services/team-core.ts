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
  const team = await loadServiceTeam(tx);
  return doneBy(await listBookable(tx), professionalId, team).map((s) => ({
    id: s.id,
    name: s.name,
    priceCents: s.priceCents,
    durationMin: s.durationMin,
    bufferMin: s.bufferMin,
    color: s.color,
    priceFrom: s.priceFrom,
    ownedByProfessional: s.ownerProfessionalId === professionalId,
  }));
}

type Catalog = Awaited<ReturnType<typeof listBookable>>;
type Team = Awaited<ReturnType<typeof loadServiceTeam>>;

/** Os serviços do catálogo que ela faz, já com o preço e o tempo dela. */
const doneBy = (catalog: Catalog, professionalId: string, { pros, links }: Team): Catalog =>
  catalog
    .filter((s) => whoDoes(s, links, pros).some((p) => p.id === professionalId))
    .map((s) => ({
      ...s,
      ...effectiveFor(s, links.find((l) => l.serviceId === s.id && l.professionalId === professionalId)),
    }));

const isTeam = ({ pros }: Team) => pros.filter((p) => p.active).length > 1;

/**
 * Catálogo do agendar para quem vai atender. Salão de uma só (ou sem profissional): o de sempre.
 * `loaded`: o `listBookable` que quem chama já leu, para não consultar duas vezes.
 */
export async function bookableFor(tx: Tx, professionalId: string | null | undefined, loaded?: Catalog): Promise<Catalog> {
  const catalog = loaded ?? (await listBookable(tx));
  if (!professionalId) return catalog;
  const team = await loadServiceTeam(tx);
  return isTeam(team) ? doneBy(catalog, professionalId, team) : catalog;
}

/** O catálogo de cada uma, para a folha trocar a lista sem ir ao servidor; `undefined` = salão de uma só. */
export async function teamServices(tx: Tx, professionalIds: string[]): Promise<Record<string, Catalog> | undefined> {
  const team = await loadServiceTeam(tx);
  if (!isTeam(team)) return undefined;
  const catalog = await listBookable(tx);
  return Object.fromEntries(professionalIds.map((id) => [id, doneBy(catalog, id, team)]));
}
