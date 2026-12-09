import { and, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { services, tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { normalizeSlug, slugProblem } from "./slug";

export type PublicSettingsInput = { on: boolean; slug: string; needsOk: boolean; serviceIds: string[] };

export type PublicSettings = {
  on: boolean;
  slug: string | null;
  needsOk: boolean;
  whatsappConnected: boolean;
  services: { id: string; name: string; durationMin: number; visible: boolean; depositRequired: boolean }[];
};

/** Estado atual da folha Ajustes > Agendamento online. "WhatsApp conectado" aqui é ter instância; o estado ao vivo é conferido na action. */
export async function loadPublicSettings(tx: Tx, tenantId: string): Promise<PublicSettings> {
  const [t] = await tx
    .select({
      on: tenants.publicBookingOn,
      slug: tenants.publicSlug,
      needsOk: tenants.publicNeedsOk,
      instance: tenants.whatsappInstance,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const list = await tx
    .select({
      id: services.id,
      name: services.name,
      durationMin: services.durationMin,
      visible: services.publicVisible,
      depositRequired: services.depositRequired,
    })
    .from(services)
    .where(sql`${services.active} and ${services.bookable}`)
    .orderBy(services.position, services.name);
  return {
    on: t?.on ?? false,
    slug: t?.slug ?? null,
    needsOk: t?.needsOk ?? false,
    whatsappConnected: !!t?.instance,
    services: list,
  };
}

/**
 * Grava a folha de Ajustes. Ligar exige WhatsApp (o código de confirmação vai por ele) e um endereço válido.
 * Endereço em outro estabelecimento: a RLS esconde a linha dele, então quem acusa é o UNIQUE do banco; o UPDATE roda
 * num savepoint para a violação não derrubar a transação inteira do chamador.
 */
export async function savePublicSettings(
  tx: Tx,
  tenantId: string,
  input: PublicSettingsInput,
): Promise<ActionResult> {
  const slug = normalizeSlug(input.slug);
  if (input.on && !slug) return fail("VALIDATION", "slug");
  if (slug) {
    const problem = slugProblem(slug);
    if (problem) return fail(problem === "reservado" ? "SLUG_RESERVED" : "VALIDATION", "slug");
  }
  const [t] = await tx.select({ instance: tenants.whatsappInstance }).from(tenants).where(eq(tenants.id, tenantId));
  if (input.on && !t?.instance) return fail("WHATSAPP_REQUIRED");

  try {
    await tx.transaction(async (sp) => {
      await sp
        .update(tenants)
        .set({ publicBookingOn: input.on, publicSlug: slug || null, publicNeedsOk: input.needsOk })
        .where(eq(tenants.id, tenantId));
    });
  } catch (e) {
    if (isUniqueViolation(e)) return fail("SLUG_TAKEN", "slug");
    throw e;
  }

  // Quem não veio na lista some do link; quem veio aparece. Só os serviços que a folha lista (ativos e agendáveis)
  // do próprio estabelecimento: pausados mantêm o que tinham, e id de outro estabelecimento não muda nada.
  const visible = [...new Set(input.serviceIds)];
  const managed = and(eq(services.tenantId, tenantId), eq(services.active, true), eq(services.bookable, true));
  await tx.update(services).set({ publicVisible: false }).where(managed);
  if (visible.length) await tx.update(services).set({ publicVisible: true }).where(and(managed, inArray(services.id, visible)));
  return ok();
}

function isUniqueViolation(e: unknown): boolean {
  for (let c: unknown = e; c && typeof c === "object"; c = (c as { cause?: unknown }).cause) {
    if ((c as { code?: unknown }).code === "23505") return true;
  }
  return false;
}
