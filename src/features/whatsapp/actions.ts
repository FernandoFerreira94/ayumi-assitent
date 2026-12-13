"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { tenants } from "@/db/schema";
import { adminFromEnv, WhatsAppAdminError, type WaState } from "@/features/messaging/evolution-admin";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { canAs } from "@/features/team/permissions";
import { writableOrReadOnly } from "@/lib/writable";
import { currentState, renewOnce, renewPairing } from "./core";
import { ensureWebhook } from "./webhook";

/** Registra o motivo técnico (sem segredos) para o erro genérico mostrado à usuária ser diagnosticável. */
function logWaError(action: string, e: unknown) {
  console.error(
    JSON.stringify({ level: "error", msg: "whatsapp_failed", action, err: e instanceof Error ? e.message : String(e) }),
  );
}

async function tenantInstance(tenantId: string): Promise<string | null> {
  const [t] = await getDb().select({ i: tenants.whatsappInstance }).from(tenants).where(eq(tenants.id, tenantId));
  return t?.i ?? null;
}

export async function whatsappStatus(): Promise<ActionResult<{ state: WaState }>> {
  const me = await requireTenant();
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const admin = adminFromEnv();
  if (!admin) return fail("WHATSAPP_UNAVAILABLE");
  try {
    const instance = await tenantInstance(tenantId);
    const state = await currentState(admin, instance);
    // Acabou de conectar (ou já estava): as respostas das clientes passam a chegar no app
    if (state === "open" && instance) await ensureWebhook(admin, instance);
    return ok({ state });
  } catch (e) {
    logWaError("status", e);
    return fail("WHATSAPP_UNAVAILABLE");
  }
}

/** Código de pareamento (8 letras/números): só para comparar com o novo; nada disso vai para a Evolution. */
const CODE_RE = /^[A-Z0-9-]{4,16}$/i;

type PairingData = { pairingCode: string; qr: string | null; connected?: boolean };

/**
 * Código de pareamento sempre novo (o timer da tela conta a partir de quando ele chega). Se a instância
 * ainda estava em "connecting" de uma tentativa anterior, a Evolution devolveria o código guardado, que
 * pode estar perto de vencer ou ser de outro número: por isso também passa pelo logout antes.
 */
async function freshCode(
  action: string,
  phone: string,
  previousCode?: string | null,
): Promise<ActionResult<PairingData>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const admin = adminFromEnv();
  if (!admin) return fail("WHATSAPP_UNAVAILABLE");
  const previous = typeof previousCode === "string" && CODE_RE.test(previousCode) ? previousCode : null;
  try {
    const r = await renewOnce(tenantId, () => renewPairing(admin, tenantId, String(phone ?? ""), { previous }));
    if (!r.ok) {
      // Conectou enquanto a dona pedia o código: não derruba a conexão, só avisa a tela
      if (r.reason === "open") return ok({ pairingCode: "", qr: null, connected: true });
      return fail("VALIDATION", "phone");
    }
    await getDb().update(tenants).set({ whatsappInstance: r.instance }).where(eq(tenants.id, tenantId));
    await ensureWebhook(admin, r.instance);
    return ok({ pairingCode: r.pairingCode, qr: r.qr });
  } catch (e) {
    logWaError(action, e);
    return fail(e instanceof WhatsAppAdminError ? "WHATSAPP_UNAVAILABLE" : "UNKNOWN");
  }
}

export async function startWhatsappPairing(phone: string): Promise<ActionResult<PairingData>> {
  return freshCode("pairing", phone);
}

/** "Gerar novo código": encerra a sessão de pareamento da instância do estúdio e pede outro código. */
export async function renewWhatsappPairing(
  phone: string,
  previousCode?: string | null,
): Promise<ActionResult<PairingData>> {
  return freshCode("renew", phone, previousCode);
}

export async function disconnectWhatsapp(): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const admin = adminFromEnv();
  if (!admin) return fail("WHATSAPP_UNAVAILABLE");
  try {
    const instance = await tenantInstance(tenantId);
    if (instance) await admin.logout(instance);
    revalidatePath("/ajustes", "layout");
    return ok();
  } catch (e) {
    logWaError("disconnect", e);
    return fail("WHATSAPP_UNAVAILABLE");
  }
}
