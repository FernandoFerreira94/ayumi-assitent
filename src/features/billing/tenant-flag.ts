import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { tenants } from "@/db/schema";
import { EMPRESA_SELLABLE } from "./buyable";
import { billingEnabled, checkoutOpen } from "./flags";

type Env = Record<string, string | undefined>;

/** Conta marcada pelo admin para ver a cobrança em teste (0135). */
export async function isTestAccount(tenantId: string): Promise<boolean> {
  const [t] = await getDb().select({ test: tenants.billingTest }).from(tenants).where(eq(tenants.id, tenantId));
  return !!t?.test;
}

/**
 * A cobrança aparece para este estabelecimento? Chave global ligada, ou conta de teste.
 * Para o que depende da cobrança inteira; o caminho do pagamento usa checkoutOpenFor
 */
export async function billingEnabledFor(tenantId: string, env: Env = process.env): Promise<boolean> {
  return billingEnabled(env) || (await isTestAccount(tenantId));
}

/** O cadastro do pagamento aparece para este estabelecimento? Cadastro aberto, ou conta de teste. */
export async function checkoutOpenFor(tenantId: string, env: Env = process.env): Promise<boolean> {
  return checkoutOpen(env) || (await isTestAccount(tenantId));
}

/** Pode abrir ou mudar cobrança no Mercado Pago: só com o cadastro aberto, e nunca numa conta de teste. */
export async function canCheckout(tenantId: string): Promise<boolean> {
  return checkoutOpen() && !(await isTestAccount(tenantId));
}

/**
 * A ida de graça para o Empresa fecha com a cobrança ligada e, enquanto ele não se vende, já com o cadastro aberto:
 * senão qualquer conta viraria Empresa de graça e compraria as faixas dele. Cortesia é conferida por quem chama.
 */
export async function freeEmpresaClosed(tenantId: string): Promise<boolean> {
  return EMPRESA_SELLABLE ? billingEnabledFor(tenantId) : checkoutOpenFor(tenantId);
}
