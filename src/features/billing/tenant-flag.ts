import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { tenants } from "@/db/schema";
import { billingEnabled } from "./flags";

type Env = Record<string, string | undefined>;

/** Conta marcada pelo admin para ver a cobrança em teste (0135). */
export async function isTestAccount(tenantId: string): Promise<boolean> {
  const [t] = await getDb().select({ test: tenants.billingTest }).from(tenants).where(eq(tenants.id, tenantId));
  return !!t?.test;
}

/**
 * A cobrança aparece para este estabelecimento? Chave global ligada, ou conta de teste.
 * Só para o que a própria conta vê: checkout, webhook e worker seguem na chave global (`billingEnabled`).
 */
export async function billingEnabledFor(tenantId: string, env: Env = process.env): Promise<boolean> {
  return billingEnabled(env) || (await isTestAccount(tenantId));
}

/** Pode abrir ou mudar cobrança no Mercado Pago: só com a chave global ligada, e nunca numa conta de teste. */
export async function canCheckout(tenantId: string): Promise<boolean> {
  return billingEnabled() && !(await isTestAccount(tenantId));
}
