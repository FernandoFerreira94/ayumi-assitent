"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant, type Tx } from "@/db/client";
import { productSales } from "@/db/schema";
import { can, canAs } from "@/features/team/permissions";
import { mayEditAppointments } from "@/features/team/guard";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { requireTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import * as core from "./core";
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

export async function sellOptionsAction(): Promise<ActionResult<core.SellOptions>> {
  return read((tx, me) => {
    if (!canAs(me, "payment.register", me.professionalId)) throw new Forbidden();
    return core.sellOptions(tx, me);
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

/** Venda paga só chega aqui depois de `confirmIdentity` na tela. A cobrança do Mercado Pago aberta passa por `cancelSaleQrAction`. */
export async function cancelSaleAction(saleId: string): Promise<ActionResult<void>> {
  if (!uuid.safeParse(saleId).success) return fail("VALIDATION");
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
