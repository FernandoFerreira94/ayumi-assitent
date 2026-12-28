import { and, asc, desc, eq, gte, inArray, lt, ne, notInArray, or, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import {
  appointments,
  clients,
  paymentsOnline,
  productSaleItems,
  productSales,
  products,
  professionals,
  services,
  stockMoves,
  tenants,
} from "@/db/schema";
import { afterPaymentChange, depositPending, serviceLabel } from "@/features/appointments/core";
import { lockTenant } from "@/features/blocks/core";
import { monthRange } from "@/features/finance/period";
import { addStockMove } from "@/features/products/core";
import type { Actor } from "@/features/team/permissions";
import {
  appointmentPaidCents,
  autoDonePaidCents,
  recordPayment,
  reverseAppointmentPayments,
  reverseSalePayments,
} from "@/features/wallet/core";
import { cardFeeCents } from "@/features/wallet/rules";
import { dayRange, todayStr } from "@/lib/dates";
import { log } from "@/lib/log";
import { saleTotals, type SaleDraft, type SaleMethod, type SaleStatus, type SaleTotals } from "./rules";

/**
 * Venda de produtos (0177). Estoque e dinheiro só mudam aqui (`settleSale`, `cancelSale`, `returnSaleStock`) e no
 * estorno do provedor (features/payments/sale-charge). Ordem das travas: lockTenant, venda, atendimento, cobrança.
 */

export type SaleErrorCode =
  | "SALE_CHANGED"
  | "SALE_CLOSED"
  | "SALE_OPEN"
  | "SALE_RENT"
  | "SALE_APPOINTMENT_CLOSED"
  | "NOT_FOUND";

export class SaleError extends Error {
  constructor(
    public saleId: string | null,
    public code: SaleErrorCode,
  ) {
    super(code);
    this.name = "SaleError";
  }
}

export type SalePreview = SaleTotals & {
  lines: { itemId?: string; productId: string; name: string; qty: number; unitCents: number; stockNow: number; stockAfter: number }[];
  client: string | null;
  service: string | null;
  dueCents: number;
  /** Há link de sinal ou restante aberto para este horário, que será cancelado */
  openLink: boolean;
};

export type SellOptions = {
  products: { id: string; name: string; priceCents: number; stock: number; sold: number }[];
  today: { id: string; time: string; client: string; service: string; dueCents: number; now: boolean; rent: boolean; day?: string }[];
  open: { saleId: string; summary: string; totalCents: number }[];
};

export type SaleRow = {
  id: string;
  status: SaleStatus;
  method: SaleMethod;
  totalCents: number;
  summary: string;
  client: string | null;
  createdAt: Date;
  paidAt: Date | null;
};

export type SaleDetail = SaleRow & {
  items: { productId: string; name: string; qty: number; unitCents: number; unitCostCents: number | null }[];
  appointmentId: string | null;
  clientId: string | null;
  productsCents: number;
  discountCents: number;
  serviceCents: number;
  feeCents: number;
  service: string | null;
  seller: string | null;
  createdBy: string | null;
  stockReturned: boolean;
};

const CLOSED = ["cancelled", "no_show"];
const stockOfSql = sql<number>`coalesce(sum(${stockMoves.qty}), 0)::int`;
export const SERVICE_ONLY = "Atendimento";

/** "Pomada (2), Óleo"; venda sem produto é o pagamento de um atendimento. */
export const summaryOf = (items: { name: string; qty: number }[]) =>
  items.length ? items.map((i) => (i.qty > 1 ? `${i.name} (${i.qty})` : i.name)).join(", ") : SERVICE_ONLY;

async function appointmentInfo(tx: Tx, id: string, lock = false) {
  if (lock) await tx.select({ id: appointments.id }).from(appointments).where(eq(appointments.id, id)).for("update");
  const [a] = await tx
    .select({
      clientId: appointments.clientId,
      status: appointments.status,
      priceCents: appointments.priceCents,
      paidAt: appointments.paidAt,
      bond: professionals.bond,
      client: clients.name,
      service: serviceLabel,
    })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .leftJoin(professionals, eq(professionals.id, appointments.professionalId))
    .leftJoin(services, eq(services.id, appointments.serviceId))
    .where(eq(appointments.id, id));
  return a ?? null;
}

/** O que falta do atendimento. A baixa automática "Recebido ao concluir" não é dinheiro que entrou. */
async function dueOf(tx: Tx, id: string, a: { status: string; priceCents: number }) {
  if (CLOSED.includes(a.status)) return 0;
  const auto = a.status === "done" ? await autoDonePaidCents(tx, id) : 0;
  return Math.max(0, a.priceCents - ((await appointmentPaidCents(tx, id)) - auto));
}

async function stockByProduct(tx: Tx, ids: string[]) {
  if (!ids.length) return new Map<string, number>();
  const rows = await tx
    .select({ id: stockMoves.productId, stock: stockOfSql })
    .from(stockMoves)
    .where(inArray(stockMoves.productId, ids))
    .groupBy(stockMoves.productId);
  return new Map(rows.map((r) => [r.id, r.stock]));
}

async function draftData(tx: Tx, d: SaleDraft, lock = false) {
  const ids = d.items.map((i) => i.productId);
  const found = ids.length
    ? await tx
        .select({
          id: products.id,
          name: products.name,
          priceCents: products.priceCents,
          costCents: products.costCents,
        })
        .from(products)
        .where(and(inArray(products.id, ids), eq(products.active, true), ne(products.useKind, "internal")))
    : [];
  const byId = new Map(found.map((p) => [p.id, p]));
  const lines = d.items.map((i) => {
    const p = byId.get(i.productId);
    if (!p || p.priceCents === null) throw new SaleError(null, "NOT_FOUND");
    return { productId: p.id, name: p.name, qty: i.qty, unitCents: p.priceCents, unitCostCents: p.costCents };
  });
  const a = d.appointmentId ? await appointmentInfo(tx, d.appointmentId, lock) : null;
  if (d.appointmentId && !a) throw new SaleError(null, "NOT_FOUND");
  const dueCents = a ? await dueOf(tx, d.appointmentId!, a) : 0;
  if (d.chargeService) {
    if (a!.bond === "rent") throw new SaleError(null, "SALE_RENT");
    if (CLOSED.includes(a!.status)) throw new SaleError(null, "SALE_APPOINTMENT_CLOSED");
  }
  let totals: SaleTotals;
  try {
    totals = saleTotals(lines, d.discountCents, d.chargeService ? dueCents : 0);
  } catch {
    throw new SaleError(null, "SALE_CHANGED");
  }
  return { lines, a, dueCents, totals };
}

export async function previewSale(tx: Tx, d: SaleDraft): Promise<SalePreview> {
  const { lines, a, dueCents, totals } = await draftData(tx, d);
  const stock = await stockByProduct(tx, lines.map((l) => l.productId));
  let client = a?.client ?? null;
  if (!a && d.clientId) {
    const [c] = await tx.select({ name: clients.name }).from(clients).where(eq(clients.id, d.clientId));
    client = c?.name ?? null;
  }
  let openLink = false;
  if (d.chargeService && d.appointmentId) {
    const [open] = await tx
      .select({ id: paymentsOnline.id })
      .from(paymentsOnline)
      .where(and(eq(paymentsOnline.appointmentId, d.appointmentId), eq(paymentsOnline.status, "open")));
    openLink = !!open;
  }
  return {
    ...totals,
    lines: lines.map((l) => ({
      productId: l.productId,
      name: l.name,
      qty: l.qty,
      unitCents: l.unitCents,
      stockNow: stock.get(l.productId) ?? 0,
      stockAfter: (stock.get(l.productId) ?? 0) - l.qty,
    })),
    client,
    service: a?.service ?? null,
    dueCents,
    openLink,
  };
}

const dayFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
const timeFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

export async function sellOptions(
  tx: Tx,
  me: Actor & { userId?: string },
  now = new Date(),
  /** Horário aberto pelo cartão: entra na lista mesmo que não seja de hoje. */
  includeId?: string,
): Promise<SellOptions> {
  const [from, to] = monthRange(todayStr(now).slice(0, 7)).range;
  const list = await tx
    .select({
      id: products.id,
      name: products.name,
      priceCents: products.priceCents,
      stock: sql<number>`coalesce((select sum(m.qty) from stock_moves m where m.product_id = products.id), 0)::int`,
      sold: sql<number>`coalesce((select sum(i.qty) from product_sale_items i join product_sales s on s.id = i.sale_id
        where i.product_id = products.id and s.status = 'paid'
        and s.paid_at >= ${from.toISOString()}::timestamptz and s.paid_at < ${to.toISOString()}::timestamptz), 0)::int`,
    })
    .from(products)
    .where(and(eq(products.active, true), ne(products.useKind, "internal")))
    .orderBy(asc(products.position), asc(products.name));

  const own = me.role === "professional";
  const [dayFrom, dayTo] = dayRange(todayStr(now));
  const rows =
    own && !me.professionalId
      ? []
      : await tx
          .select({
            id: appointments.id,
            startsAt: appointments.startsAt,
            endsAt: appointments.endsAt,
            status: appointments.status,
            priceCents: appointments.priceCents,
            client: clients.name,
            service: serviceLabel,
            bond: professionals.bond,
          })
          .from(appointments)
          .innerJoin(clients, eq(clients.id, appointments.clientId))
          .leftJoin(professionals, eq(professionals.id, appointments.professionalId))
          .leftJoin(services, eq(services.id, appointments.serviceId))
          .where(
            and(
              or(
                and(gte(appointments.startsAt, dayFrom), lt(appointments.startsAt, dayTo)),
                includeId ? eq(appointments.id, includeId) : undefined,
              ),
              notInArray(appointments.status, ["cancelled", "no_show"]),
              own ? eq(appointments.professionalId, me.professionalId!) : undefined,
            ),
          )
          .orderBy(asc(appointments.startsAt));
  const today: SellOptions["today"] = [];
  for (const r of rows)
    today.push({
      id: r.id,
      time: timeFmt.format(r.startsAt),
      ...(r.startsAt < dayFrom || r.startsAt >= dayTo ? { day: dayFmt.format(r.startsAt) } : {}),
      client: r.client,
      service: r.service,
      dueCents: await dueOf(tx, r.id, r),
      now: r.startsAt <= now && r.endsAt > now,
      rent: r.bond === "rent",
    });

  const waiting = await tx
    .select({ saleId: productSales.id, totalCents: productSales.totalCents })
    .from(productSales)
    .where(
      and(
        eq(productSales.status, "awaiting"),
        inArray(productSales.method, ["qr_mp", "pix_key"]),
        own ? eq(productSales.createdBy, me.userId ?? "") : undefined,
      ),
    )
    .orderBy(desc(productSales.createdAt));
  const items = await itemsOf(tx, waiting.map((w) => w.saleId));
  return {
    products: list.map((p) => ({ ...p, priceCents: p.priceCents! })),
    today,
    open: waiting.map((w) => ({ ...w, summary: summaryOf(items.get(w.saleId) ?? []) })),
  };
}

async function itemsOf(tx: Tx, saleIds: string[]) {
  const map = new Map<string, (typeof productSaleItems.$inferSelect)[]>();
  if (!saleIds.length) return map;
  const rows = await tx
    .select()
    .from(productSaleItems)
    .where(inArray(productSaleItems.saleId, saleIds))
    .orderBy(asc(productSaleItems.name));
  for (const r of rows) map.set(r.saleId, [...(map.get(r.saleId) ?? []), r]);
  return map;
}

export async function createSale(
  tx: Tx,
  t: { tenantId: string; userId: string | null },
  d: SaleDraft,
  now = new Date(),
): Promise<{ saleId: string; status: SaleStatus; repeated: boolean }> {
  await lockTenant(tx, t.tenantId);
  const [done] = await tx
    .select({ id: productSales.id, status: productSales.status })
    .from(productSales)
    .where(eq(productSales.requestKey, d.requestKey));
  if (done) return { saleId: done.id, status: done.status, repeated: true };
  if (d.chargeService) {
    const [open] = await tx
      .select({ id: productSales.id })
      .from(productSales)
      .where(
        and(
          eq(productSales.appointmentId, d.appointmentId!),
          eq(productSales.status, "awaiting"),
          sql`${productSales.serviceCents} > 0`,
        ),
      );
    if (open) throw new SaleError(open.id, "SALE_OPEN");
  }
  const { lines, a, totals } = await draftData(tx, d, true);
  if (totals.totalCents !== d.expectedTotalCents) throw new SaleError(null, "SALE_CHANGED");
  let clientId = a?.clientId ?? null;
  if (!a && d.clientId) {
    const [c] = await tx.select({ id: clients.id }).from(clients).where(eq(clients.id, d.clientId));
    if (!c) throw new SaleError(null, "NOT_FOUND");
    clientId = c.id;
  }
  const [sale] = await tx
    .insert(productSales)
    .values({
      tenantId: t.tenantId,
      clientId,
      appointmentId: d.appointmentId,
      status: "awaiting",
      method: d.method,
      ...totals,
      requestKey: d.requestKey,
      createdBy: t.userId,
      createdAt: now,
    })
    .returning({ id: productSales.id });
  if (lines.length)
    await tx.insert(productSaleItems).values(lines.map((l) => ({ tenantId: t.tenantId, saleId: sale.id, ...l })));
  // Link de sinal ou restante do mesmo horário sai do ar: senão o cliente pagaria duas vezes
  if (d.chargeService)
    await tx
      .update(paymentsOnline)
      .set({ status: "cancelled" })
      .where(and(eq(paymentsOnline.appointmentId, d.appointmentId!), eq(paymentsOnline.status, "open")));
  if (d.method === "qr_mp" || d.method === "pix_key") return { saleId: sale.id, status: "awaiting", repeated: false };
  await settleSale(tx, sale.id, { paymentId: null, userId: t.userId }, now);
  return { saleId: sale.id, status: "paid", repeated: false };
}

/** Trava o estabelecimento e a venda, nessa ordem. null = não é deste estabelecimento. */
export async function lockSale(tx: Tx, saleId: string) {
  const [found] = await tx
    .select({ tenantId: productSales.tenantId })
    .from(productSales)
    .where(eq(productSales.id, saleId));
  if (!found) return null;
  await lockTenant(tx, found.tenantId);
  const [s] = await tx.select().from(productSales).where(eq(productSales.id, saleId)).for("update");
  return s ?? null;
}

const ledgerMethod = (m: SaleMethod) => (m === "qr_mp" || m === "pix_key" ? "pix" : m);
const SERVICE_REASON = "Recebido na venda";

/** A única baixa: estoque de cada item e a parte do serviço no extrato. Repetir devolve "duplicate". */
export async function settleSale(
  tx: Tx,
  saleId: string,
  by: { paymentId: string | null; userId: string | null },
  now = new Date(),
): Promise<"paid" | "duplicate"> {
  const s = await lockSale(tx, saleId);
  if (!s) throw new SaleError(saleId, "NOT_FOUND");
  if (s.status !== "awaiting" && s.status !== "review") return "duplicate";
  const items = await tx.select().from(productSaleItems).where(eq(productSaleItems.saleId, saleId));
  for (const i of items)
    await addStockMove(tx, {
      tenantId: s.tenantId,
      productId: i.productId,
      kind: "sale",
      qty: i.qty,
      unitCostCents: i.unitCostCents,
      tabLineRef: i.id,
      createdBy: by.userId,
      occurredAt: now,
    });
  if (s.serviceCents > 0) await payService(tx, s, by, now);
  const [t] = await tx.select({ feeBps: tenants.cardFeeBps }).from(tenants).where(eq(tenants.id, s.tenantId));
  const method = ledgerMethod(s.method);
  await tx
    .update(productSales)
    .set({
      status: "paid",
      paidAt: now,
      feeCents: cardFeeCents(s.productsCents - s.discountCents, method, t?.feeBps ?? 0, false),
    })
    .where(eq(productSales.id, saleId));
  return "paid";
}

async function payService(
  tx: Tx,
  s: typeof productSales.$inferSelect,
  by: { paymentId: string | null; userId: string | null },
  now: Date,
) {
  const a = s.appointmentId ? await appointmentInfo(tx, s.appointmentId, true) : null;
  const clientId = a?.clientId ?? s.clientId;
  if (!clientId) {
    log("warn", "sale_service_orphan", { sale: s.id });
    return;
  }
  const open = !!a && !CLOSED.includes(a.status);
  const due = open ? await dueOf(tx, s.appointmentId!, a) : 0;
  const into = Math.min(s.serviceCents, due);
  const wasPending = open ? await depositPending(tx, s.appointmentId!) : false;
  if (into > 0 && a!.status === "done")
    await reverseAppointmentPayments(tx, s.appointmentId!, by.userId, { onlyAuto: true, reason: "Pago na venda" });
  const base = {
    tenantId: s.tenantId,
    clientId,
    method: ledgerMethod(s.method),
    reason: SERVICE_REASON,
    createdBy: by.userId,
    occurredAt: now,
    saleId: s.id,
  };
  const external = (suffix: string) => (by.paymentId ? `mp:${by.paymentId}:${suffix}` : undefined);
  if (into > 0)
    await recordPayment(tx, { ...base, appointmentId: s.appointmentId, amountCents: into, externalId: external("s") });
  // Pago por outro meio enquanto o QR estava aberto, ou horário fechado: o excedente vira crédito do cliente
  if (s.serviceCents > into)
    await recordPayment(tx, {
      ...base,
      appointmentId: null,
      amountCents: s.serviceCents - into,
      externalId: external("sx"),
    });
  if (into <= 0) return;
  await afterPaymentChange(tx, s.appointmentId!, wasPending, false, now);
  if ((await appointmentPaidCents(tx, s.appointmentId!)) >= a!.priceCents)
    await tx
      .update(appointments)
      .set({ paidAt: now, paymentMethod: base.method })
      .where(and(eq(appointments.id, s.appointmentId!), sql`${appointments.paidAt} is null`));
}

/** Devolve ao estoque o que a venda baixou (uma vez só: a anulação aponta para a baixa). */
export async function returnSaleStock(tx: Tx, saleId: string, userId: string | null): Promise<void> {
  const s = await lockSale(tx, saleId);
  if (!s) throw new SaleError(saleId, "NOT_FOUND");
  const items = await tx.select({ id: productSaleItems.id }).from(productSaleItems).where(eq(productSaleItems.saleId, saleId));
  if (!items.length) return;
  const moves = await tx
    .select()
    .from(stockMoves)
    .where(
      and(
        eq(stockMoves.kind, "sale"),
        inArray(stockMoves.tabLineRef, items.map((i) => i.id)),
        sql`not exists (select 1 from stock_moves r where r.reverses_id = ${stockMoves.id})`,
      ),
    );
  for (const m of moves)
    await addStockMove(tx, {
      tenantId: m.tenantId,
      productId: m.productId,
      kind: "return",
      qty: -m.qty,
      unitCostCents: m.unitCostCents,
      reversesId: m.id,
      createdBy: userId,
    });
}

/** Desfaz a parte do serviço: anula as linhas da venda e tira o "pago" do atendimento que deixou de estar coberto. */
export async function undoSaleService(
  tx: Tx,
  s: { id: string; appointmentId: string | null },
  userId: string | null,
  reason: string,
) {
  await reverseSalePayments(tx, s.id, userId, reason);
  if (!s.appointmentId) return;
  const a = await appointmentInfo(tx, s.appointmentId);
  if (a?.paidAt && (await appointmentPaidCents(tx, s.appointmentId)) < a.priceCents)
    await tx.update(appointments).set({ paidAt: null, paymentMethod: null }).where(eq(appointments.id, s.appointmentId));
}

export async function cancelSale(tx: Tx, saleId: string, userId: string | null, now = new Date()): Promise<"cancelled" | "closed"> {
  const s = await lockSale(tx, saleId);
  if (!s) throw new SaleError(saleId, "NOT_FOUND");
  if (s.status !== "awaiting" && s.status !== "paid") return "closed";
  if (s.status === "paid") {
    await returnSaleStock(tx, saleId, userId);
    await undoSaleService(tx, s, userId, "Venda cancelada");
  }
  await tx.update(productSales).set({ status: "cancelled", cancelledAt: now }).where(eq(productSales.id, saleId));
  await tx
    .update(paymentsOnline)
    .set({ status: "cancelled" })
    .where(and(eq(paymentsOnline.saleId, saleId), eq(paymentsOnline.status, "open")));
  return "cancelled";
}

export async function resolveReview(
  tx: Tx,
  saleId: string,
  choice: "delivered" | "returned",
  userId: string | null,
): Promise<"paid" | "refunded" | "closed"> {
  const s = await lockSale(tx, saleId);
  if (!s) throw new SaleError(saleId, "NOT_FOUND");
  if (s.status !== "review") return "closed";
  if (choice === "returned") {
    await tx.update(productSales).set({ status: "refunded" }).where(eq(productSales.id, saleId));
    return "refunded";
  }
  const [c] = await tx
    .select({ paymentId: paymentsOnline.mpPaymentId })
    .from(paymentsOnline)
    .where(eq(paymentsOnline.saleId, saleId));
  await settleSale(tx, saleId, { paymentId: c?.paymentId ?? null, userId });
  return "paid";
}

const rowFields = {
  id: productSales.id,
  status: productSales.status,
  method: productSales.method,
  totalCents: productSales.totalCents,
  client: clients.name,
  createdAt: productSales.createdAt,
  paidAt: productSales.paidAt,
};

/** Vendas do mês (pela data do pagamento, ou da criação). Cobrança só de atendimento aparece só para conferir. */
export async function listSales(tx: Tx, month: string): Promise<SaleRow[]> {
  const [from, to] = monthRange(month).range;
  const when = sql`coalesce(${productSales.paidAt}, ${productSales.createdAt})`;
  const rows = await tx
    .select(rowFields)
    .from(productSales)
    .leftJoin(clients, eq(clients.id, productSales.clientId))
    .where(
      and(
        sql`${when} >= ${from.toISOString()}::timestamptz and ${when} < ${to.toISOString()}::timestamptz`,
        or(sql`${productSales.productsCents} > 0`, eq(productSales.status, "review")),
      ),
    )
    .orderBy(desc(productSales.createdAt));
  const items = await itemsOf(tx, rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, summary: summaryOf(items.get(r.id) ?? []) }));
}

export async function saleDetail(tx: Tx, saleId: string): Promise<SaleDetail | null> {
  const [r] = await tx
    .select({
      ...rowFields,
      productsCents: productSales.productsCents,
      discountCents: productSales.discountCents,
      serviceCents: productSales.serviceCents,
      feeCents: productSales.feeCents,
      createdBy: productSales.createdBy,
      seller: sql<string | null>`stock_author_name(${productSales.createdBy})`,
      appointmentId: productSales.appointmentId,
      clientId: productSales.clientId,
    })
    .from(productSales)
    .leftJoin(clients, eq(clients.id, productSales.clientId))
    .where(eq(productSales.id, saleId));
  if (!r) return null;
  const items = (await itemsOf(tx, [saleId])).get(saleId) ?? [];
  const a = r.appointmentId ? await appointmentInfo(tx, r.appointmentId) : null;
  let stockReturned = false;
  if (items.length) {
    const returned = await tx
      .select({ id: stockMoves.id })
      .from(stockMoves)
      .where(
        and(
          inArray(stockMoves.tabLineRef, items.map((i) => i.id)),
          sql`exists (select 1 from stock_moves x where x.reverses_id = ${stockMoves.id})`,
        ),
      )
      .limit(1);
    stockReturned = returned.length > 0;
  }
  return {
    ...r,
    summary: summaryOf(items),
    items: items.map((i) => ({ productId: i.productId, name: i.name, qty: i.qty, unitCents: i.unitCents, unitCostCents: i.unitCostCents })),
    service: a?.service ?? null,
    stockReturned,
  };
}

/** Só a parte dos produtos das vendas pagas (a do serviço já está no extrato do cliente). */
export async function salesTotals(
  tx: Tx,
  [from, to]: [Date, Date],
): Promise<{ netCents: number; costCents: number; feeCents: number; missingCost: number }> {
  const paid = and(eq(productSales.status, "paid"), gte(productSales.paidAt, from), lt(productSales.paidAt, to));
  const [money] = await tx
    .select({
      netCents: sql<number>`coalesce(sum(${productSales.productsCents} - ${productSales.discountCents}), 0)`.mapWith(Number),
      feeCents: sql<number>`coalesce(sum(${productSales.feeCents}), 0)`.mapWith(Number),
    })
    .from(productSales)
    .where(paid);
  const [cost] = await tx
    .select({
      costCents: sql<number>`coalesce(sum(${productSaleItems.qty} * coalesce(${productSaleItems.unitCostCents}, 0)), 0)`.mapWith(Number),
      missingCost: sql<number>`count(distinct ${productSaleItems.productId}) filter (where ${productSaleItems.unitCostCents} is null)`.mapWith(Number),
    })
    .from(productSaleItems)
    .innerJoin(productSales, eq(productSales.id, productSaleItems.saleId))
    .where(paid);
  return { netCents: money.netCents, feeCents: money.feeCents, costCents: cost.costCents, missingCost: cost.missingCost };
}

export type PaidSale = {
  id: string;
  /** Só a parte dos produtos (a do serviço está no extrato do cliente) */
  cents: number;
  method: SaleMethod;
  paidAt: Date;
  clientId: string | null;
  clientName: string | null;
  createdBy: string | null;
  summary: string;
};

/** Vendas pagas com produto no período, para as outras telas de dinheiro. */
export async function paidSales(
  tx: Tx,
  [from, to]: [Date, Date],
  filter: { clientId?: string; createdBy?: string } = {},
): Promise<PaidSale[]> {
  const rows = await tx
    .select({
      id: productSales.id,
      cents: sql<number>`${productSales.productsCents} - ${productSales.discountCents}`.mapWith(Number),
      method: productSales.method,
      paidAt: productSales.paidAt,
      clientId: productSales.clientId,
      clientName: clients.name,
      createdBy: productSales.createdBy,
    })
    .from(productSales)
    .leftJoin(clients, eq(clients.id, productSales.clientId))
    .where(
      and(
        eq(productSales.status, "paid"),
        gte(productSales.paidAt, from),
        lt(productSales.paidAt, to),
        sql`${productSales.productsCents} > ${productSales.discountCents}`,
        filter.clientId ? eq(productSales.clientId, filter.clientId) : undefined,
        filter.createdBy ? eq(productSales.createdBy, filter.createdBy) : undefined,
      ),
    )
    .orderBy(desc(productSales.paidAt), desc(productSales.id));
  const items = await itemsOf(tx, rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, paidAt: r.paidAt!, summary: summaryOf(items.get(r.id) ?? []) }));
}

/** `qr_mp` e `pix_key` contam como Pix. */
export const payMethodOf = ledgerMethod;
