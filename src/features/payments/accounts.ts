import "server-only";
import { and, eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { lockTenant } from "@/features/blocks/core";
import { paymentAccounts, paymentsOnline, tenants, productSales } from "@/db/schema";
import { readToken, writeToken } from "@/features/google/token-crypto";
import { MpAuthError, type MpTokens, type PaymentGateway } from "./gateway";

const RENEW_BEFORE_MS = 7 * 86_400_000;

export const mpEnabled = (env: Record<string, string | undefined> = process.env) => env.MP_ENABLED === "true";

/** Grava (ou troca) a conta conectada do estabelecimento, com os tokens cifrados. */
export async function saveAccount(tx: Tx, tenantId: string, t: MpTokens, now = new Date()): Promise<void> {
  const row = {
    mpUserId: t.userId,
    accessToken: await writeToken(t.accessToken),
    refreshToken: t.refreshToken ? await writeToken(t.refreshToken) : null,
    publicKey: t.publicKey,
    liveMode: t.liveMode,
    expiresAt: t.expiresAt,
    status: "active" as const,
    updatedAt: now,
  };
  await tx
    .insert(paymentAccounts)
    .values({ tenantId, ...row, connectedAt: now })
    .onConflictDoUpdate({ target: paymentAccounts.tenantId, set: row });
}

/**
 * Conta recém-conectada (volta do OAuth): grava os tokens e já passa o sinal para o Mercado Pago, porque
 * quem conectou acabou de escolher essa forma. A renovação de token usa `saveAccount` e não mexe na escolha.
 */
export async function connectAccount(tx: Tx, tenantId: string, t: MpTokens, now = new Date()): Promise<void> {
  await saveAccount(tx, tenantId, t, now);
  await tx.update(tenants).set({ depositMode: "mercadopago" }).where(eq(tenants.id, tenantId));
}

/** Voltou ao Pix próprio: os links do Mercado Pago ainda abertos deixam de valer. */
export async function cancelOpenCharges(tx: Tx, tenantId: string): Promise<void> {
  // Venda esperando o QR do Mercado Pago morre junto com a cobrança (venda antes da cobrança: ordem das travas)
  await lockTenant(tx, tenantId);
  await tx
    .update(productSales)
    .set({ status: "cancelled", cancelledAt: new Date() })
    .where(
      and(eq(productSales.tenantId, tenantId), eq(productSales.status, "awaiting"), eq(productSales.method, "qr_mp")),
    );
  await tx
    .update(paymentsOnline)
    .set({ status: "cancelled" })
    .where(and(eq(paymentsOnline.tenantId, tenantId), eq(paymentsOnline.status, "open")));
}

/** Volta para o Pix próprio (o estabelecimento desconectou aqui ou no Mercado Pago). */
async function fallBackToPixKey(tx: Tx, tenantId: string) {
  await cancelOpenCharges(tx, tenantId);
  await tx.update(tenants).set({ depositMode: "pix_key" }).where(eq(tenants.id, tenantId));
}

export async function disconnect(tx: Tx, tenantId: string): Promise<void> {
  await tx.delete(paymentAccounts).where(eq(paymentAccounts.tenantId, tenantId));
  await fallBackToPixKey(tx, tenantId);
}

export type ActiveAccount = { tenantId: string; mpUserId: string; accessToken: string; liveMode: boolean };

/**
 * Token válido da conta do estabelecimento (renova faltando menos de 7 dias). Conta revogada no Mercado Pago:
 * marca `revoked`, volta o sinal para o Pix próprio e devolve null (o agendar segue sem a página de pagamento).
 */
export async function activeAccount(
  tx: Tx,
  tenantId: string,
  gw: PaymentGateway,
  now = new Date(),
): Promise<ActiveAccount | null> {
  const [a] = await tx.select().from(paymentAccounts).where(eq(paymentAccounts.tenantId, tenantId));
  if (!a || a.status !== "active") return null;
  let accessToken = await readToken(a.accessToken);
  if (!accessToken) return null;
  if (a.expiresAt.getTime() - now.getTime() < RENEW_BEFORE_MS) {
    const refresh = await readToken(a.refreshToken);
    try {
      if (!refresh) throw new MpAuthError("sem refresh_token");
      const t = await gw.refresh(refresh);
      await saveAccount(tx, a.tenantId, t, now);
      accessToken = t.accessToken;
    } catch (e) {
      if (!(e instanceof MpAuthError)) throw e;
      await markRevoked(tx, a.tenantId, now);
      return null;
    }
  }
  return { tenantId: a.tenantId, mpUserId: a.mpUserId, accessToken, liveMode: a.liveMode };
}

export async function markRevoked(tx: Tx, tenantId: string, now = new Date()): Promise<void> {
  await tx
    .update(paymentAccounts)
    .set({ status: "revoked", updatedAt: now })
    .where(eq(paymentAccounts.tenantId, tenantId));
  await fallBackToPixKey(tx, tenantId);
}

/** O que a tela de Ajustes mostra (sem token). */
export async function accountView(tx: Tx) {
  const [a] = await tx
    .select({
      status: paymentAccounts.status,
      liveMode: paymentAccounts.liveMode,
      connectedAt: paymentAccounts.connectedAt,
    })
    .from(paymentAccounts)
    .limit(1);
  return a ?? null;
}
