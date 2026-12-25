import { and, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { paymentAccounts, services, tenants, waitlistEntries } from "@/db/schema";
import { waConnectedSql } from "@/features/messaging/provider";
import { hasPgCode } from "@/lib/pg-error";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { normalizeSlug, slugProblem } from "./slug";

export type PublicWindowDays = 7 | 14 | 30;

export type PublicSettingsInput = {
  on: boolean;
  slug: string;
  needsOk: boolean;
  serviceIds: string[];
  windowDays: PublicWindowDays;
  payFull: boolean;
  waitlistOn: boolean;
};

export type PublicSettings = {
  on: boolean;
  slug: string | null;
  needsOk: boolean;
  whatsappConnected: boolean;
  windowDays: PublicWindowDays;
  payFull: boolean;
  waitlistOn: boolean;
  /** Mercado Pago ligado nos ajustes e conta ativa: o link pode cobrar sinal ou o total */
  payOnline: boolean;
  /** Entradas da fila ainda esperando horário */
  waitlistCount: number;
  services: { id: string; name: string; durationMin: number; priceCents: number; visible: boolean; depositRequired: boolean }[];
};

/** Mercado Pago ligado nos ajustes (`deposit_mode`) e conta conectada ativa: o link pode cobrar sinal ou o total. */
export async function payOnlineFor(tx: Tx, tenantId: string, depositMode?: string): Promise<boolean> {
  const mode =
    depositMode ?? (await tx.select({ m: tenants.depositMode }).from(tenants).where(eq(tenants.id, tenantId)))[0]?.m;
  if (mode !== "mercadopago") return false;
  const [acct] = await tx
    .select({ tenantId: paymentAccounts.tenantId })
    .from(paymentAccounts)
    .where(and(eq(paymentAccounts.tenantId, tenantId), eq(paymentAccounts.status, "active")));
  return !!acct;
}

/** Estado atual da folha Ajustes > Agendamento online. "WhatsApp conectado" segue `waConnectedSql`; o estado ao vivo é conferido na action. */
export async function loadPublicSettings(tx: Tx, tenantId: string): Promise<PublicSettings> {
  const [t] = await tx
    .select({
      on: tenants.publicBookingOn,
      slug: tenants.publicSlug,
      needsOk: tenants.publicNeedsOk,
      connected: sql<boolean>`${waConnectedSql}`,
      windowDays: tenants.publicWindowDays,
      payFull: tenants.publicPayFull,
      waitlistOn: tenants.publicWaitlistOn,
      depositMode: tenants.depositMode,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const payOnline = await payOnlineFor(tx, tenantId, t?.depositMode ?? "");
  const [{ n: waitlistCount }] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(waitlistEntries)
    .where(and(eq(waitlistEntries.tenantId, tenantId), eq(waitlistEntries.status, "waiting")));
  const list = await tx
    .select({
      id: services.id,
      name: services.name,
      durationMin: services.durationMin,
      priceCents: services.priceCents,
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
    whatsappConnected: !!t?.connected,
    windowDays: t?.windowDays ?? 14,
    payFull: t?.payFull ?? false,
    waitlistOn: t?.waitlistOn ?? true,
    payOnline,
    waitlistCount,
    services: list,
  };
}

/** Endereço já normalizado e válido, ou o motivo da recusa. */
function checkSlug(raw: string): { ok: true; slug: string } | Extract<ActionResult, { ok: false }> {
  const slug = normalizeSlug(raw);
  const problem = slugProblem(slug);
  if (problem) return fail(problem === "reservado" ? "SLUG_RESERVED" : "VALIDATION", "slug") as Extract<ActionResult, { ok: false }>;
  return { ok: true, slug };
}

/** UPDATE num savepoint: o UNIQUE do endereço não derruba a transação inteira do chamador. */
async function updateTenant(tx: Tx, tenantId: string, set: Partial<typeof tenants.$inferInsert>): Promise<ActionResult> {
  try {
    await tx.transaction(async (sp) => {
      await sp.update(tenants).set(set).where(eq(tenants.id, tenantId));
    });
  } catch (e) {
    if (hasPgCode(e, "23505")) return fail("SLUG_TAKEN", "slug");
    throw e;
  }
  return ok();
}

/**
 * Quem não veio na lista some do link; quem veio aparece. Só os serviços que a tela lista (ativos e agendáveis)
 * do próprio estabelecimento: pausados mantêm o que tinham, e id de outro estabelecimento não muda nada.
 */
async function setVisibleServices(tx: Tx, tenantId: string, ids: string[]) {
  const visible = [...new Set(ids)];
  const managed = and(eq(services.tenantId, tenantId), eq(services.active, true), eq(services.bookable, true));
  await tx.update(services).set({ publicVisible: false }).where(managed);
  if (visible.length) await tx.update(services).set({ publicVisible: true }).where(and(managed, inArray(services.id, visible)));
}

export type PublicSettingsPatch = {
  needsOk?: boolean;
  windowDays?: PublicWindowDays;
  deposit?: boolean;
  payFull?: boolean;
  waitlistOn?: boolean;
  serviceIds?: string[];
  slug?: string;
};

/** Um ajuste por vez: grava só o que veio, para um toque não desfazer o outro. */
export async function patchPublicSettings(tx: Tx, tenantId: string, patch: PublicSettingsPatch): Promise<ActionResult> {
  const set: Partial<typeof tenants.$inferInsert> = {};
  if (patch.slug !== undefined) {
    const s = checkSlug(patch.slug);
    if (!s.ok) return s;
    set.publicSlug = s.slug;
  }
  if (patch.needsOk !== undefined) set.publicNeedsOk = patch.needsOk;
  if (patch.windowDays !== undefined) set.publicWindowDays = patch.windowDays;
  if (patch.deposit !== undefined) set.publicDeposit = patch.deposit;
  if (patch.payFull !== undefined) set.publicPayFull = patch.payFull;
  if (patch.waitlistOn !== undefined) set.publicWaitlistOn = patch.waitlistOn;
  if (Object.keys(set).length) {
    const res = await updateTenant(tx, tenantId, set);
    if (!res.ok) return res;
  }
  if (patch.serviceIds) await setVisibleServices(tx, tenantId, patch.serviceIds);
  return ok();
}

/** Primeira vez: grava o endereço e liga juntos; sem WhatsApp ou com endereço recusado, nada muda. */
export async function turnOnPublicBooking(tx: Tx, tenantId: string, raw: string): Promise<ActionResult> {
  const s = checkSlug(raw);
  if (!s.ok) return s;
  const [t] = await tx.select({ instance: tenants.whatsappInstance }).from(tenants).where(eq(tenants.id, tenantId));
  if (!t?.instance) return fail("WHATSAPP_REQUIRED");
  return updateTenant(tx, tenantId, { publicSlug: s.slug, publicBookingOn: true });
}

/**
 * Grava a folha de Ajustes. Ligar exige WhatsApp (o código de confirmação vai por ele) e um endereço válido.
 * Endereço em outro estabelecimento: a RLS esconde a linha dele, então quem acusa é o UNIQUE do banco.
 */
export async function savePublicSettings(
  tx: Tx,
  tenantId: string,
  input: PublicSettingsInput,
): Promise<ActionResult> {
  const slug = normalizeSlug(input.slug);
  if (![7, 14, 30].includes(input.windowDays)) return fail("VALIDATION", "windowDays");
  if (input.on && !slug) return fail("VALIDATION", "slug");
  if (slug) {
    const problem = slugProblem(slug);
    if (problem) return fail(problem === "reservado" ? "SLUG_RESERVED" : "VALIDATION", "slug");
  }
  const [t] = await tx.select({ connected: sql<boolean>`${waConnectedSql}` }).from(tenants).where(eq(tenants.id, tenantId));
  if (input.on && !t?.connected) return fail("WHATSAPP_REQUIRED");

  const res = await updateTenant(tx, tenantId, {
    publicBookingOn: input.on,
    publicSlug: slug || null,
    publicNeedsOk: input.needsOk,
    publicWindowDays: input.windowDays,
    // "Pagar tudo" só vale com agendamento na hora: esperando o ok da dona não há cobrança no ato
    publicPayFull: input.payFull && !input.needsOk,
    publicWaitlistOn: input.waitlistOn,
  });
  if (!res.ok) return res;
  await setVisibleServices(tx, tenantId, input.serviceIds);
  return ok();
}

/**
 * Liga/desliga o link sem mexer no resto. Ligar pede endereço já salvo e WhatsApp (mesmas regras de `savePublicSettings`).
 * Desligar sempre vale.
 */
export async function setPublicBookingOn(tx: Tx, tenantId: string, on: boolean): Promise<ActionResult> {
  if (on) {
    const [t] = await tx
      .select({ slug: tenants.publicSlug, connected: sql<boolean>`${waConnectedSql}` })
      .from(tenants)
      .where(eq(tenants.id, tenantId));
    if (!t?.slug) return fail("VALIDATION", "slug");
    if (!t.connected) return fail("WHATSAPP_REQUIRED");
  }
  await tx.update(tenants).set({ publicBookingOn: on }).where(eq(tenants.id, tenantId));
  return ok();
}
