import { and, eq, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { clientPackages, packageTemplates, professionals, promotions } from "@/db/schema";
import type { Actor } from "@/features/team/permissions";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { canOwnOffers, inScope, normalizeScope, type Scope } from "./offer-scope";

/**
 * Quem cria e mexe em pacote e promoção (Empresa): a dona em tudo ("salon") e a profissional com a chave do
 * contrato só nas dela ("own"). Gerente e profissional sem a chave: null. Sempre dentro de `withTenant`.
 */
export type OfferActor = { mode: "salon" } | { mode: "own"; professionalId: string } | null;

export type OfferOwnership = { professionalIds: Scope; createdByProfessionalId: string | null };

/** Oferta da dona para o salão todo (como tudo o que existia antes da 0138). */
export const SALON_OFFER: OfferOwnership = { professionalIds: null, createdByProfessionalId: null };

export async function offerActorOf(tx: Tx, me: Actor): Promise<OfferActor> {
  if (me.role === "owner") return { mode: "salon" };
  if (me.role !== "professional" || !me.professionalId) return null;
  const [p] = await tx
    .select({ bond: professionals.bond, flag: professionals.canOwnOffers, active: professionals.active })
    .from(professionals)
    .where(eq(professionals.id, me.professionalId));
  return p?.active && canOwnOffers(p.bond, p.flag) ? { mode: "own", professionalId: me.professionalId } : null;
}

/** A profissional só mexe no que ela mesma criou e que continua valendo só com ela. */
export function canEditOffer(actor: OfferActor, offer: OfferOwnership): boolean {
  if (!actor) return false;
  if (actor.mode === "salon") return true;
  const { professionalIds: scope, createdByProfessionalId } = offer;
  return createdByProfessionalId === actor.professionalId && scope?.length === 1 && scope[0] === actor.professionalId;
}

/** Vender: dona e gerente, qualquer pacote; a profissional, os do salão todo e os que a incluem. */
export const maySeeSale = (me: Actor, scope: Scope) =>
  me.role !== "professional" || (!!me.professionalId && inScope(scope, me.professionalId));

/** Idem pelo id do modelo; vale com ou sem a chave (a chave é para criar oferta). */
export async function maySellPackage(tx: Tx, me: Actor, templateId: string): Promise<boolean> {
  if (me.role !== "professional") return true;
  const offer = await offerOwnership(tx, "package", templateId);
  return !!offer && maySeeSale(me, offer.professionalIds);
}

/** A linha do pacote ou promoção diz de quem é; null = não existe neste salão. */
export async function offerOwnership(
  tx: Tx,
  target: "promotion" | "package",
  id: string,
): Promise<OfferOwnership | null> {
  const table = target === "package" ? packageTemplates : promotions;
  const [row] = await tx
    .select({ professionalIds: table.professionalIds, createdByProfessionalId: table.createdByProfessionalId })
    .from(table)
    .where(eq(table.id, id));
  return row ?? null;
}

/**
 * Escopo a gravar. No modo próprio é sempre ela (o que veio da tela é ignorado); a dona escolhe entre as
 * profissionais ativas.
 */
export async function resolveScope(
  tx: Tx,
  actor: NonNullable<OfferActor>,
  raw: readonly string[] | null | undefined,
): Promise<ActionResult<Scope>> {
  if (actor.mode === "own") return ok<Scope>([actor.professionalId]);
  if (!raw?.length) return ok<Scope>(null);
  if (raw.length > 100) return fail("VALIDATION", "professionalIds");
  const active = await tx.select({ id: professionals.id }).from(professionals).where(eq(professionals.active, true));
  return normalizeScope(
    raw,
    active.map((p) => p.id),
  );
}

const onlyHer = (column: typeof packageTemplates.professionalIds | typeof promotions.professionalIds, id: string) =>
  sql`${column} = array[${id}]::uuid[]`;

/** Chave desligada: pausa o que a própria profissional criou. O que a dona criou para ela continua. */
export async function pauseOwnOffers(tx: Tx, professionalId: string): Promise<void> {
  for (const table of [packageTemplates, promotions]) {
    await tx
      .update(table)
      .set({ paused: true })
      .where(and(eq(table.createdByProfessionalId, professionalId), onlyHer(table.professionalIds, professionalId)));
  }
}

/**
 * Profissional desativada: as ofertas só dela saem do ar. Se os atendimentos passaram para outra, ela entra no
 * escopo dos pacotes já vendidos, para as sessões continuarem tendo com quem ser usadas.
 */
export async function releaseOffersOf(tx: Tx, professionalId: string, toProfessionalId: string | null): Promise<void> {
  for (const table of [packageTemplates, promotions]) {
    await tx.update(table).set({ paused: true }).where(onlyHer(table.professionalIds, professionalId));
  }
  if (!toProfessionalId) return;
  await tx
    .update(clientPackages)
    .set({ professionalIds: [professionalId, toProfessionalId].sort() })
    .where(sql`${clientPackages.professionalIds} = array[${professionalId}]::uuid[]`);
}
