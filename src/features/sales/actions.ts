"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant, type Tx } from "@/db/client";
import { paymentsOnline, productSales, tenants } from "@/db/schema";
import { activeAccount } from "@/features/payments/accounts";
import { MpApiError, MpAuthError } from "@/features/payments/gateway";
import { mayAskProvider } from "@/features/payments/ask-throttle";
import { applyProviderPayment, payCharge } from "@/features/payments/charges";
import { createMercadoPago } from "@/features/payments/mercadopago";
import { notifyOwnerOutcome } from "@/features/payments/notify";
import { cancelSaleCharge, openSaleCharge, SALE_PAYER_EMAIL, saleQrEnabled } from "@/features/payments/sale-charge";
import { can, canAs } from "@/features/team/permissions";
import { mayEditAppointments } from "@/features/team/guard";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { requireTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import * as core from "./core";
import { saleQr, type SaleQr } from "./qr";
import { saleDraft, saleProfitCents, type SaleDraft, type SaleStatus } from "./rules";

type Me = Awaited<ReturnType<typeof requireTenant>>;
const uuid = z.uuid();
const PATHS = ["/produtos", "/financeiro", "/pagamentos", "/agenda"];
const revalidate = () => PATHS.forEach((p) => revalidatePath(p));

/** Quem pode vender: no atendimento, quem registra o pagamento dele; avulsa, quem registra o próprio. */
async function maySell(tx: Tx, me: Me, appointmentId: string | null) {
  return appointmentId
    ? mayEditAppointments(tx, me, [appointmentId], "payment.register")
    : canAs(me, "payment.register", me.professionalId);
}

/** Ver, confirmar e cancelar: a mesma regra de vender, ou quem criou. Profissional só cancela o que vendeu. */
async function mayTouch(tx: Tx, me: Me, saleId: string, cancel = false) {
  const [s] = await tx
    .select({ appointmentId: productSales.appointmentId, createdBy: productSales.createdBy, status: productSales.status })
    .from(productSales)
    .where(eq(productSales.id, saleId));
  if (!s) throw new core.SaleError(saleId, "NOT_FOUND");
  const author = !!me.userId && s.createdBy === me.userId;
  if (cancel && me.role === "professional") return { ...s, allowed: author };
  return { ...s, allowed: author || (await maySell(tx, me, s.appointmentId)) };
}

class Forbidden extends Error {}

function toFail(e: unknown): ActionResult<never> {
  if (e instanceof Forbidden) return fail("FORBIDDEN");
  if (e instanceof core.SaleError) return fail(e.code, e.saleId ?? undefined);
  log("error", "sale_action_failed", errCode(e));
  return fail("UNKNOWN");
}

async function read<T>(run: (tx: Tx, me: Me) => Promise<T>): Promise<ActionResult<T>> {
  const me = await requireTenant();
  try {
    return ok(await withTenant(me.tenantId, (tx) => run(tx, me)));
  } catch (e) {
    return toFail(e);
  }
}

async function write<T>(run: (tx: Tx, me: Me) => Promise<T>): Promise<ActionResult<T>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  try {
    const data = await withTenant(me.tenantId, (tx) => run(tx, me));
    revalidate();
    return ok(data);
  } catch (e) {
    return toFail(e);
  }
}

/** "mp": QR do Mercado Pago, confirma sozinho; "pix_key": chave própria; "none": falta cadastrar a chave. */
export type SellData = core.SellOptions & { qr: "mp" | "pix_key" | "none" };

export async function sellOptionsAction(appointmentId?: string): Promise<ActionResult<SellData>> {
  if (appointmentId && !uuid.safeParse(appointmentId).success) return fail("VALIDATION");
  return read(async (tx, me) => {
    if (!canAs(me, "payment.register", me.professionalId)) throw new Forbidden();
    const [t] = await tx
      .select({ mode: tenants.depositMode, key: tenants.pixKey })
      .from(tenants)
      .where(eq(tenants.id, me.tenantId));
    const mp =
      saleQrEnabled() && t?.mode === "mercadopago" && !!(await activeAccount(tx, me.tenantId, createMercadoPago()));
    const data = await core.sellOptions(tx, me, new Date(), appointmentId);
    return { ...data, qr: mp ? "mp" : t?.key ? "pix_key" : "none" };
  });
}

export async function previewSaleAction(input: SaleDraft): Promise<ActionResult<core.SalePreview>> {
  const d = saleDraft.safeParse(input);
  if (!d.success) return fail("VALIDATION");
  return read(async (tx, me) => {
    if (!(await maySell(tx, me, d.data.appointmentId))) throw new Forbidden();
    return core.previewSale(tx, d.data);
  });
}

export async function createSaleAction(
  input: SaleDraft,
): Promise<ActionResult<{ saleId: string; status: SaleStatus; repeated: boolean }>> {
  const d = saleDraft.safeParse(input);
  if (!d.success) return fail("VALIDATION");
  if (d.data.method === "qr_mp" && !saleQrEnabled()) return fail("VALIDATION", "method");
  return write(async (tx, me) => {
    if (!(await maySell(tx, me, d.data.appointmentId))) throw new Forbidden();
    return core.createSale(tx, me, d.data);
  });
}

/** "Já caiu na conta": só para o QR da chave Pix própria, que o Bubbly não enxerga. */
export async function confirmPixKeyAction(saleId: string): Promise<ActionResult<{ result: "paid" | "duplicate" }>> {
  if (!uuid.safeParse(saleId).success) return fail("VALIDATION");
  return write(async (tx, me) => {
    const s = await mayTouch(tx, me, saleId);
    if (!s.allowed) throw new Forbidden();
    const sale = await core.lockSale(tx, saleId);
    if (sale?.method !== "pix_key" || sale.status !== "awaiting") throw new core.SaleError(saleId, "SALE_CLOSED");
    return { result: await core.settleSale(tx, saleId, { paymentId: null, userId: me.userId }) };
  });
}

/** Venda paga só chega aqui depois de `confirmIdentity` na tela. */
export async function cancelSaleAction(saleId: string): Promise<ActionResult<void>> {
  if (!uuid.safeParse(saleId).success) return fail("VALIDATION");
  // QR do Mercado Pago aberto só morre depois de cancelar lá
  const open = await read(async (tx) => {
    const [s] = await tx
      .select({ method: productSales.method, status: productSales.status })
      .from(productSales)
      .where(eq(productSales.id, saleId));
    return s?.method === "qr_mp" && s.status === "awaiting";
  });
  if (open.ok && open.data) {
    const r = await cancelSaleQrAction(saleId);
    return r.ok ? ok() : r;
  }
  return write(async (tx, me) => {
    const s = await mayTouch(tx, me, saleId, true);
    if (!s.allowed) throw new Forbidden();
    if ((await core.cancelSale(tx, saleId, me.userId)) === "closed") throw new core.SaleError(saleId, "SALE_CLOSED");
  });
}

export async function resolveReviewAction(
  saleId: string,
  choice: "delivered" | "returned",
): Promise<ActionResult<void>> {
  if (!uuid.safeParse(saleId).success || !["delivered", "returned"].includes(choice)) return fail("VALIDATION");
  return write(async (tx, me) => {
    if (!(await mayTouch(tx, me, saleId)).allowed) throw new Forbidden();
    if ((await core.resolveReview(tx, saleId, choice, me.userId)) === "closed")
      throw new core.SaleError(saleId, "SALE_CLOSED");
  });
}

export async function returnSaleStockAction(saleId: string): Promise<ActionResult<void>> {
  if (!uuid.safeParse(saleId).success) return fail("VALIDATION");
  return write(async (tx, me) => {
    const s = await mayTouch(tx, me, saleId, true);
    if (!s.allowed) throw new Forbidden();
    if (s.status !== "refunded") throw new core.SaleError(saleId, "SALE_CLOSED");
    await core.returnSaleStock(tx, saleId, me.userId);
  });
}

export async function saleDetailAction(
  saleId: string,
): Promise<ActionResult<core.SaleDetail & { profitCents: number | null }>> {
  if (!uuid.safeParse(saleId).success) return fail("VALIDATION");
  return read(async (tx, me) => {
    if (!(await mayTouch(tx, me, saleId)).allowed) throw new Forbidden();
    const d = (await core.saleDetail(tx, saleId))!;
    // Custo e lucro são do dinheiro do estabelecimento
    if (can(me.role, "finance.salon")) return { ...d, profitCents: saleProfitCents(d, d.items) };
    return { ...d, items: d.items.map((i) => ({ ...i, unitCostCents: null })), feeCents: 0, profitCents: null };
  });
}

/** Limite de tentativas por venda, igual ao da página de pagamento. */
const tries = new Map<string, number[]>();
function tooMany(key: string, max = 8, now = Date.now()) {
  const recent = (tries.get(key) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  if (tries.size > 5_000) tries.clear();
  tries.set(key, recent);
  return recent.length > max;
}

/** Gera (ou repete, com a mesma chave de idempotência) o Pix do Mercado Pago e devolve o QR. */
export async function startSaleQrAction(saleId: string): Promise<ActionResult<SaleQr>> {
  if (!uuid.safeParse(saleId).success) return fail("VALIDATION");
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!saleQrEnabled()) return fail("VALIDATION", "method");
  if (tooMany(saleId)) return fail("SALE_QR_BUSY");
  try {
    const gw = createMercadoPago();
    const { chargeId } = await withTenant(me.tenantId, async (tx) => {
      if (!(await mayTouch(tx, me, saleId)).allowed) throw new Forbidden();
      return openSaleCharge(tx, saleId);
    });
    const pending = await withTenant(me.tenantId, async (tx) => {
      const [c] = await tx
        .select({ qr: paymentsOnline.pixQr })
        .from(paymentsOnline)
        .where(eq(paymentsOnline.id, chargeId));
      if (c?.qr) return null;
      const r = await payCharge(tx, gw, chargeId, { method: "pix", payerEmail: SALE_PAYER_EMAIL });
      if (!r.ok) throw new core.SaleError(saleId, "SALE_CLOSED");
      return r.applied === "pending" ? null : { applied: r.applied, amountCents: r.payment.amountCents };
    });
    if (pending) await notifyOwnerOutcome(me.tenantId, { ...pending, chargeId });
    return ok(await withTenant(me.tenantId, (tx) => saleQr(tx, saleId)));
  } catch (e) {
    // Mercado Pago recusou ou caiu: a venda continua aguardando e "Tentar de novo" reusa a mesma cobrança
    if (e instanceof MpApiError || e instanceof MpAuthError) {
      log("warn", "sale_qr_failed", errCode(e));
      return fail("SALE_QR_UNAVAILABLE");
    }
    return toFail(e);
  }
}

/** A tela pergunta a cada 5 s; o Mercado Pago é consultado no máximo a cada 15 s. */
export async function saleStatusAction(saleId: string): Promise<ActionResult<SaleQr>> {
  if (!uuid.safeParse(saleId).success) return fail("VALIDATION");
  const me = await requireTenant();
  try {
    const before = await withTenant(me.tenantId, async (tx) => {
      if (!(await mayTouch(tx, me, saleId)).allowed) throw new Forbidden();
      const [c] = await tx
        .select({ id: paymentsOnline.id, mpPaymentId: paymentsOnline.mpPaymentId })
        .from(paymentsOnline)
        .where(eq(paymentsOnline.saleId, saleId));
      return { qr: await saleQr(tx, saleId), charge: c };
    });
    const { charge, qr } = before;
    const now = new Date();
    if (!(qr.auto && qr.state === "awaiting" && charge?.mpPaymentId && mayAskProvider(charge.id, now))) return ok(qr);
    const gw = createMercadoPago();
    // Mercado Pago fora ou token a renovar: a tela segue esperando; o aviso e o worker cobrem
    const asked = await withTenant(me.tenantId, async (tx) => {
      const acc = await activeAccount(tx, me.tenantId, gw, now);
      if (!acc) return null;
      const p = await gw.getPayment(acc.accessToken, charge.mpPaymentId!);
      if (p.status === "pending") return null;
      return { applied: await applyProviderPayment(tx, p, acc, now), amountCents: p.amountCents };
    }).catch((e) => {
      log("warn", "sale_status_ask_failed", errCode(e));
      return null;
    });
    if (!asked) return ok(qr);
    await notifyOwnerOutcome(me.tenantId, { ...asked, chargeId: charge.id }, now);
    revalidate();
    return ok(await withTenant(me.tenantId, (tx) => saleQr(tx, saleId)));
  } catch (e) {
    return toFail(e);
  }
}

export async function cancelSaleQrAction(saleId: string): Promise<ActionResult<{ result: "cancelled" | "paid" }>> {
  if (!uuid.safeParse(saleId).success) return fail("VALIDATION");
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  try {
    await withTenant(me.tenantId, async (tx) => {
      if (!(await mayTouch(tx, me, saleId, true)).allowed) throw new Forbidden();
    });
    const result = await cancelSaleCharge(me.tenantId, saleId, me.userId, createMercadoPago());
    if (result === "unavailable") return fail("SALE_QR_UNAVAILABLE");
    revalidate();
    return ok({ result });
  } catch (e) {
    return toFail(e);
  }
}
