import { and, asc, desc, eq, gte, inArray, isNull, lt, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Tx } from "@/db/client";
import { expenses, productSaleItems, products, stockMoves } from "@/db/schema";
import { todayStr } from "@/lib/dates";
import { parseMoney } from "@/lib/money";
import { lockTenant } from "@/features/blocks/core";
import { insertExpense } from "@/features/finance/expenses";
import { monthRange } from "@/features/finance/period";
import { countToMove, moveSign, type MonthMove, type ProductDraft, type StockKind, type UseKind } from "./rules";

export type ProductRow = {
  id: string;
  name: string;
  category: string | null;
  useKind: UseKind;
  priceCents: number | null;
  costCents: number | null;
  minStock: number | null;
  stock: number;
  soldThisMonth: number;
  active: boolean;
};

/** Valor em reais que não converte; `field` diz em qual campo do formulário mostrar a mensagem. */
export class InvalidMoneyError extends Error {
  constructor(readonly field: "price" | "cost") {
    super(field === "price" ? "Preço inválido" : "Custo inválido");
  }
}

function toCents(text: string | undefined, field: "price" | "cost"): number | null {
  if (text === undefined) return null;
  const cents = parseMoney(text);
  if (cents === null) throw new InvalidMoneyError(field);
  return cents;
}

const draftValues = (d: ProductDraft) => ({
  name: d.name,
  category: d.category ?? null,
  useKind: d.useKind,
  priceCents: toCents(d.price, "price"),
  costCents: toCents(d.cost, "cost"),
  minStock: d.minStock ?? null,
});

/** Catálogo com estoque (soma do extrato) e vendidos no mês corrente de Brasília. */
export async function listProducts(tx: Tx, opts: { includeArchived?: boolean } = {}): Promise<ProductRow[]> {
  const [from, to] = monthRange(todayStr().slice(0, 7)).range;
  return tx
    .select({
      id: products.id,
      name: products.name,
      category: products.category,
      useKind: products.useKind,
      priceCents: products.priceCents,
      costCents: products.costCents,
      minStock: products.minStock,
      active: products.active,
      stock: sql<number>`coalesce(sum(${stockMoves.qty}), 0)::int`,
      soldThisMonth: sql<number>`coalesce((select sum(i.qty) from product_sale_items i
        join product_sales s on s.id = i.sale_id
        where i.product_id = products.id and s.status = 'paid'
        and s.paid_at >= ${from.toISOString()}::timestamptz and s.paid_at < ${to.toISOString()}::timestamptz), 0)::int`,
    })
    .from(products)
    .leftJoin(stockMoves, eq(stockMoves.productId, products.id))
    .where(opts.includeArchived ? undefined : eq(products.active, true))
    .groupBy(products.id)
    .orderBy(asc(products.position), asc(products.name));
}

export type MonthStockMove = MonthMove & { productId: string };
export type PurchaseLine = {
  id: string;
  productId: string;
  name: string;
  useKind: UseKind;
  qty: number;
  unitCostCents: number | null;
  priceCents: number | null;
  occurredAt: Date;
};

/**
 * Compras, uso no salão e perdas do mês corrente de Brasília (card "Entrou de mercadoria").
 * Baixa sem custo próprio usa o custo atual do produto; `purchases` é a lista da folha "Ver compras".
 */
export async function monthStock(tx: Tx): Promise<{ moves: MonthStockMove[]; purchases: PurchaseLine[] }> {
  const [from, to] = monthRange(todayStr().slice(0, 7)).range;
  const rows = await tx
    .select({
      id: stockMoves.id,
      productId: stockMoves.productId,
      kind: stockMoves.kind,
      qty: stockMoves.qty,
      occurredAt: stockMoves.occurredAt,
      day: sql<number>`extract(day from ${stockMoves.occurredAt} at time zone 'America/Sao_Paulo')::int`,
      unitCostCents: sql<number | null>`coalesce(${stockMoves.unitCostCents}, ${products.costCents})`,
      name: products.name,
      useKind: products.useKind,
      priceCents: products.priceCents,
    })
    .from(stockMoves)
    .innerJoin(products, eq(products.id, stockMoves.productId))
    .where(
      and(
        inArray(stockMoves.kind, ["purchase", "internal_use", "loss"]),
        gte(stockMoves.occurredAt, from),
        lt(stockMoves.occurredAt, to),
      ),
    )
    .orderBy(asc(stockMoves.occurredAt));
  return {
    moves: rows.map((r) => ({
      productId: r.productId,
      kind: r.kind as StockKind,
      qty: r.qty,
      day: r.day,
      unitCostCents: r.unitCostCents,
    })),
    purchases: rows
      .filter((r) => r.kind === "purchase" && r.qty > 0)
      .reverse()
      .map((r) => ({
        id: r.id,
        productId: r.productId,
        name: r.name,
        useKind: r.useKind as UseKind,
        qty: r.qty,
        unitCostCents: r.unitCostCents,
        priceCents: r.priceCents,
        occurredAt: r.occurredAt,
      })),
  };
}

export async function createProduct(tx: Tx, tenantId: string, draft: ProductDraft): Promise<string> {
  const [row] = await tx
    .insert(products)
    .values({ tenantId, ...draftValues(draft) })
    .returning({ id: products.id });
  return row.id;
}

export async function updateProduct(tx: Tx, id: string, draft: ProductDraft): Promise<boolean> {
  const rows = await tx
    .update(products)
    .set({ ...draftValues(draft), updatedAt: new Date() })
    .where(eq(products.id, id))
    .returning({ id: products.id });
  return rows.length > 0;
}

export async function archiveProduct(tx: Tx, id: string): Promise<boolean> {
  const rows = await tx
    .update(products)
    .set({ active: false, archivedAt: new Date(), updatedAt: new Date() })
    .where(eq(products.id, id))
    .returning({ id: products.id });
  return rows.length > 0;
}

/** Sem movimentos apaga de vez; com movimentos arquiva, porque o extrato é só inserção e aponta para o produto. */
export async function deleteProduct(tx: Tx, id: string): Promise<"deleted" | "archived"> {
  const [used] = await tx.select({ id: stockMoves.id }).from(stockMoves).where(eq(stockMoves.productId, id)).limit(1);
  // Venda aguardando pagamento ainda não baixou o estoque, mas já aponta para o produto
  const [sold] = await tx
    .select({ id: productSaleItems.id })
    .from(productSaleItems)
    .where(eq(productSaleItems.productId, id))
    .limit(1);
  if (used || sold) {
    await archiveProduct(tx, id);
    return "archived";
  }
  await tx.delete(products).where(eq(products.id, id));
  return "deleted";
}

export type StockMoveInput = {
  tenantId: string;
  productId: string;
  kind: StockKind;
  /** Positiva, o sinal vem do tipo; em `count` é ignorada (vale `counted`) */
  qty: number;
  unitCostCents?: number | null;
  /** Compra lançada também como gasto "Produtos" no Financeiro */
  asExpense?: boolean;
  /** Contagem: quanto a pessoa contou na prateleira */
  counted?: number;
  /** Contagem vinda de "Tirar do estoque": nunca sobe o saldo (CountAboveStockError) */
  lowerOnly?: boolean;
  reason?: string | null;
  createdBy?: string | null;
  /** Horário que gerou a baixa (consumo no atendimento) */
  appointmentId?: string | null;
  occurredAt?: Date;
  /** Item da venda que baixou (único por venda) */
  tabLineRef?: string;
  /** Anulação de outro movimento (devolução) */
  reversesId?: string;
};

/** Grava um movimento no extrato. Contagem igual ao sistema não grava nada (moveId null). */
export async function addStockMove(
  tx: Tx,
  input: StockMoveInput,
): Promise<{ moveId: string | null; expenseId: string | null }> {
  // Contagem lê o saldo e grava a diferença: sem a trava, duas contagens juntas somariam a correção duas vezes
  await lockTenant(tx, input.tenantId);
  const [product] = await tx.select({ name: products.name }).from(products).where(eq(products.id, input.productId));
  if (!product) throw new Error(`Produto ${input.productId} não encontrado neste estúdio`);

  let qty: number;
  if (input.kind === "count") {
    if (input.counted === undefined) throw new Error("Contagem sem a quantidade contada");
    const [{ stock }] = await tx
      .select({ stock: sql<number>`coalesce(sum(${stockMoves.qty}), 0)::int` })
      .from(stockMoves)
      .where(eq(stockMoves.productId, input.productId));
    const diff = countToMove(stock, input.counted, { lowerOnly: input.lowerOnly });
    if (diff === null) return { moveId: null, expenseId: null };
    qty = diff;
  } else {
    qty = moveSign(input.kind, input.qty);
  }

  const occurredAt = input.occurredAt ?? new Date();
  const unitCost = input.unitCostCents ?? null;
  let expenseId: string | null = null;
  if (input.kind === "purchase" && unitCost !== null) {
    await tx
      .update(products)
      .set({ costCents: unitCost, updatedAt: new Date() })
      .where(eq(products.id, input.productId));
    const total = Math.abs(qty) * unitCost;
    // Gasto de zero não existe no Financeiro (brinde, amostra): fica só o movimento
    if (input.asExpense && total > 0) {
      const [e] = await insertExpense(tx, input.tenantId, {
        spentOn: todayStr(occurredAt),
        amount: total,
        category: "produtos",
        note: `Compra: ${product.name}`,
      }).returning({ id: expenses.id });
      expenseId = e.id;
    }
  }

  const [move] = await tx
    .insert(stockMoves)
    .values({
      tenantId: input.tenantId,
      productId: input.productId,
      kind: input.kind,
      qty,
      unitCostCents: unitCost,
      expenseId,
      reason: input.reason ?? null,
      createdBy: input.createdBy ?? null,
      appointmentId: input.appointmentId ?? null,
      tabLineRef: input.tabLineRef ?? null,
      reversesId: input.reversesId ?? null,
      occurredAt,
    })
    .returning({ id: stockMoves.id });
  return { moveId: move.id, expenseId };
}

/** Extrato do produto, mais novo primeiro, sem as linhas anuladas nem as próprias anulações. */
export async function productHistory(
  tx: Tx,
  productId: string,
  opts: { limit?: number } = {},
): Promise<{ kind: StockKind; qty: number; occurredAt: Date; reason: string | null; createdByName: string | null }[]> {
  const reversal = alias(stockMoves, "reversal");
  const query = tx
    .select({
      kind: stockMoves.kind,
      qty: stockMoves.qty,
      occurredAt: stockMoves.occurredAt,
      reason: stockMoves.reason,
      // Quem lançou; null = o próprio app (ou usuário apagado)
      createdByName: sql<string | null>`stock_author_name(${stockMoves.createdBy})`,
    })
    .from(stockMoves)
    .where(
      and(
        eq(stockMoves.productId, productId),
        isNull(stockMoves.reversesId),
        notExists(
          tx
            .select({ one: sql`1` })
            .from(reversal)
            .where(eq(reversal.reversesId, stockMoves.id)),
        ),
      ),
    )
    .orderBy(desc(stockMoves.occurredAt), desc(stockMoves.createdAt));
  return opts.limit === undefined ? query : query.limit(opts.limit);
}
