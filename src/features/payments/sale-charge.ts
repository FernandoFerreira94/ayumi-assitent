import "server-only";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { withTenant, type Tx } from "@/db/client";
import { paymentsOnline, productSales } from "@/db/schema";
import { cancelSale, lockSale, SaleError, settleSale, undoSaleService } from "@/features/sales/core";
import { salePaymentStep } from "@/features/sales/rules";
import { errCode, log } from "@/lib/log";
import { activeAccount, mpEnabled } from "./accounts";
import { applyProviderPayment, hashLinkToken, type Applied } from "./charges";
import type { MpPayment, PaymentGateway } from "./gateway";

/** A API exige um e-mail de quem paga; no balcão não há. Nenhum dado do cliente sai. */
export const SALE_PAYER_EMAIL = "pagamento@bubbly.app.br";
export const SALE_QR_MINUTES = 30;
export const saleQrEnabled = (env: Record<string, string | undefined> = process.env) =>
  mpEnabled(env) && env.MP_SALE_QR === "true";

type Charge = typeof paymentsOnline.$inferSelect;
type SaleCharge = Charge & { saleId: string };

/** Cria ou acha a cobrança da venda. Sem order gerada e vencida, renova a validade. */
export async function openSaleCharge(tx: Tx, saleId: string, now = new Date()): Promise<{ chargeId: string }> {
  const s = await lockSale(tx, saleId);
  if (!s) throw new SaleError(saleId, "NOT_FOUND");
  if (s.status !== "awaiting" || s.method !== "qr_mp") throw new SaleError(saleId, "SALE_CLOSED");
  const expiresAt = new Date(now.getTime() + SALE_QR_MINUTES * 60_000);
  const [c] = await tx.select().from(paymentsOnline).where(eq(paymentsOnline.saleId, saleId));
  if (c) {
    if (c.status !== "open") throw new SaleError(saleId, "SALE_CLOSED");
    if (!c.mpPaymentId && c.expiresAt <= now)
      await tx.update(paymentsOnline).set({ expiresAt }).where(eq(paymentsOnline.id, c.id));
    return { chargeId: c.id };
  }
  const [row] = await tx
    .insert(paymentsOnline)
    .values({
      tenantId: s.tenantId,
      saleId,
      kind: "sale",
      amountCents: s.totalCents,
      // Venda não tem página pública: o hash é de um token que ninguém recebe
      linkTokenHash: hashLinkToken(randomBytes(24).toString("base64url")),
      expiresAt,
    })
    .returning({ id: paymentsOnline.id });
  return { chargeId: row.id };
}

const markPaid = (tx: Tx, c: Charge, p: MpPayment, now: Date) =>
  tx
    .update(paymentsOnline)
    .set({ status: "paid", paidAt: now, mpPaymentId: p.id, method: p.method })
    .where(eq(paymentsOnline.id, c.id));

async function freshCharge(tx: Tx, id: string): Promise<Charge> {
  const [c] = await tx.select().from(paymentsOnline).where(eq(paymentsOnline.id, id));
  return c;
}

/** Pagamento aprovado e com valor exato. Decide depois de travar a venda. */
export async function applySalePayment(tx: Tx, c: SaleCharge, p: MpPayment, now: Date): Promise<Applied> {
  const s = await lockSale(tx, c.saleId);
  if (!s) return "ignored";
  const charge = await freshCharge(tx, c.id);
  const step = salePaymentStep({ status: s.status, paidAt: s.paidAt, paymentId: charge.mpPaymentId }, p.id);
  if (step === "double") return "sale_double";
  if (step === "duplicate") return "duplicate";
  if (step === "settle") {
    await settleSale(tx, s.id, { paymentId: p.id, userId: null }, now);
    await markPaid(tx, c, p, now);
    return "sale_paid";
  }
  await tx.update(productSales).set({ status: "review" }).where(eq(productSales.id, s.id));
  await markPaid(tx, c, p, now);
  return "sale_review";
}

/** Entrou um valor diferente: nada vai ao estoque nem ao Financeiro; a pessoa escolhe. */
export async function mismatchSale(tx: Tx, c: SaleCharge, p: MpPayment): Promise<Applied> {
  const s = await lockSale(tx, c.saleId);
  if (!s) return "ignored";
  if (s.paidAt || !["awaiting", "cancelled", "expired"].includes(s.status)) return "duplicate";
  await tx.update(productSales).set({ status: "review" }).where(eq(productSales.id, s.id));
  await tx.update(paymentsOnline).set({ status: "mismatch", mpPaymentId: p.id }).where(eq(paymentsOnline.id, c.id));
  return "mismatch";
}

/** Estorno no Mercado Pago. O estoque não volta sozinho: o produto pode não ter voltado. */
export async function refundSale(tx: Tx, c: SaleCharge, paymentId: string): Promise<Applied> {
  const s = await lockSale(tx, c.saleId);
  if (!s) return "ignored";
  const charge = await freshCharge(tx, c.id);
  // Devolução do segundo pagamento (pago duas vezes) não mexe na venda
  if (charge.mpPaymentId && charge.mpPaymentId !== paymentId) return "duplicate";
  if (charge.status === "refunded") return "duplicate";
  await tx.update(paymentsOnline).set({ status: "refunded" }).where(eq(paymentsOnline.id, c.id));
  if (s.status !== "paid" && s.status !== "review" && s.status !== "awaiting") return "duplicate";
  if (s.status === "paid") await undoSaleService(tx, s, null, "Estorno no Mercado Pago");
  await tx.update(productSales).set({ status: "refunded" }).where(eq(productSales.id, s.id));
  return "sale_refunded";
}

/**
 * Cancelar o QR: pede ao Mercado Pago primeiro (fora das travas). Se já tinha sido pago, aplica e devolve "paid".
 * Sem resposta, nada muda.
 */
export async function cancelSaleCharge(
  tenantId: string,
  saleId: string,
  userId: string | null,
  gw: PaymentGateway,
  now = new Date(),
): Promise<"cancelled" | "paid" | "unavailable"> {
  const found = await withTenant(tenantId, async (tx) => {
    const [s] = await tx.select({ id: productSales.id }).from(productSales).where(eq(productSales.id, saleId));
    if (!s) throw new SaleError(saleId, "NOT_FOUND");
    const [c] = await tx.select().from(paymentsOnline).where(eq(paymentsOnline.saleId, saleId));
    const acc = c?.mpPaymentId ? await activeAccount(tx, tenantId, gw, now) : null;
    return { orderId: c?.mpPaymentId ?? null, acc };
  });
  const { orderId, acc } = found;
  if (orderId) {
    if (!acc) return "unavailable";
    try {
      await gw.cancelOrder(acc.accessToken, orderId);
    } catch (e) {
      // Já paga, já cancelada ou fora do ar: quem diz é a consulta
      log("warn", "sale_cancel_order_failed", errCode(e));
      const p = await gw.getPayment(acc.accessToken, orderId).catch(() => null);
      if (p?.status === "approved") {
        await withTenant(tenantId, (tx) => applyProviderPayment(tx, p, acc, now));
        return "paid";
      }
      if (p?.status !== "cancelled" && p?.status !== "rejected") return "unavailable";
    }
  }
  return withTenant(tenantId, async (tx) => {
    const s = await lockSale(tx, saleId);
    // Pago entre a resposta do Mercado Pago e a trava: não cancelar por cima
    if (s?.status === "paid") return "paid" as const;
    if ((await cancelSale(tx, saleId, userId, now)) === "closed") throw new SaleError(saleId, "SALE_CLOSED");
    return "cancelled" as const;
  });
}
