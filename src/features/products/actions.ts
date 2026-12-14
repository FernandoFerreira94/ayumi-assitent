"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { products } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { parseMoney } from "@/lib/money";
import { requireTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import { canAs } from "@/features/team/permissions";
import {
  addStockMove,
  createProduct,
  deleteProduct,
  InvalidMoneyError,
  productHistory,
  updateProduct,
} from "./core";
import { CountAboveStockError, expenseTooBig, moveDraft, productDraft, type StockKind } from "./rules";

const PATH = "/produtos";
const fieldOf = (e: z.ZodError) => e.issues[0]?.path.join(".") ?? "";
const text = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
};
// Campo numérico vazio = não informado (o zod recusa NaN)
const intOrUndefined = (v: string | undefined) => (v === undefined || v.trim() === "" ? undefined : Number(v));

/** Cria (sem `id`) ou edita um produto. Valor em reais que não converte volta no campo dele (price/cost). */
export async function saveProductAction(
  _prev: ActionResult<{ id: string }> | null,
  fd: FormData,
): Promise<ActionResult<{ id: string }>> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(writable, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = writable;
  const rawId = text(fd, "id");
  const id = rawId ? z.string().uuid().safeParse(rawId) : null;
  if (id && !id.success) return fail("VALIDATION");
  const parsed = productDraft.safeParse({
    name: text(fd, "name") ?? "",
    category: text(fd, "category"),
    useKind: text(fd, "useKind"),
    // Só uso no salão não tem preço de venda, mesmo que o campo tenha ficado preenchido antes de trocar o tipo
    price: text(fd, "useKind") === "internal" ? undefined : text(fd, "price"),
    cost: text(fd, "cost"),
    minStock: intOrUndefined(text(fd, "minStock")),
  });
  if (!parsed.success) return fail("VALIDATION", fieldOf(parsed.error));
  // Só no cadastro: vira uma contagem no extrato, para o estoque já nascer com saldo
  const initialQty = intOrUndefined(text(fd, "initialQty")) ?? 0;
  if (!Number.isInteger(initialQty) || initialQty < 0 || initialQty > 9999) return fail("VALIDATION", "initialQty");
  try {
    const saved = await withTenant(tenantId, async (tx) => {
      if (!id) {
        const created = await createProduct(tx, tenantId, parsed.data);
        if (initialQty > 0) {
          await addStockMove(tx, {
            tenantId,
            productId: created,
            kind: "count",
            qty: initialQty,
            counted: initialQty,
            reason: "Quantidade inicial",
          });
        }
        return created;
      }
      return (await updateProduct(tx, id.data, parsed.data)) ? id.data : null;
    });
    if (!saved) return fail("NOT_FOUND");
    revalidatePath(PATH);
    return ok({ id: saved });
  } catch (e) {
    if (e instanceof InvalidMoneyError) return fail("VALIDATION", e.field);
    return fail("UNKNOWN");
  }
}

/** Sem movimentos apaga; com movimentos arquiva (o extrato continua apontando para ele). */
export async function deleteProductAction(
  _prev: ActionResult<{ result: "deleted" | "archived" }> | null,
  fd: FormData,
): Promise<ActionResult<{ result: "deleted" | "archived" }>> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(writable, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = writable;
  const id = z.string().uuid().safeParse(fd.get("id"));
  if (!id.success) return fail("VALIDATION");
  try {
    const result = await withTenant(tenantId, async (tx) => {
      const [found] = await tx.select({ id: products.id }).from(products).where(eq(products.id, id.data));
      return found ? deleteProduct(tx, id.data) : null;
    });
    if (!result) return fail("NOT_FOUND");
    revalidatePath(PATH);
    return ok({ result });
  } catch {
    return fail("UNKNOWN");
  }
}

/** Tipos que a folha de estoque grava (venda e devolução entram pela Parte 2). */
const SHEET_KINDS = ["purchase", "internal_use", "loss", "count"] as const satisfies readonly StockKind[];

/**
 * Compra, uso no salão, perda ou contagem. Na contagem `qty` é quanto tem na prateleira (pode ser 0)
 * e nunca acima do estoque: a contagem fica em "Tirar do estoque" (quem tem mais usa "Chegou mercadoria").
 * Compra com "Lançar como despesa" exige o custo de cada (sem ele o núcleo não lançaria nada no Financeiro)
 * e total abaixo de R$ 100.000. Produto arquivado não recebe movimento (NOT_FOUND).
 */
export async function stockMoveAction(
  _prev: ActionResult<{ changed: boolean; expense: boolean }> | null,
  fd: FormData,
): Promise<ActionResult<{ changed: boolean; expense: boolean }>> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(writable, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId, userId } = writable;
  const head = z
    .object({ productId: z.string().uuid(), kind: z.enum(SHEET_KINDS) })
    .safeParse({ productId: fd.get("productId"), kind: fd.get("kind") });
  if (!head.success) return fail("VALIDATION");
  const { productId, kind } = head.data;
  const qty = intOrUndefined(text(fd, "qty"));

  let input: Parameters<typeof addStockMove>[1];
  if (kind === "count") {
    const counted = z.number().int().min(0).max(9999).safeParse(qty);
    if (!counted.success) return fail("VALIDATION", "qty");
    // A contagem da folha está em "Tirar do estoque": só abaixa o saldo
    input = { tenantId, productId, kind, qty: 0, counted: counted.data, lowerOnly: true, createdBy: userId };
  } else {
    const isPurchase = kind === "purchase";
    const parsed = moveDraft.safeParse({
      qty,
      unitCost: isPurchase ? text(fd, "unitCost") : undefined,
      asExpense: isPurchase && fd.get("asExpense") === "on",
    });
    if (!parsed.success) return fail("VALIDATION", fieldOf(parsed.error));
    const { unitCost, asExpense } = parsed.data;
    const unitCostCents = unitCost === undefined ? null : parseMoney(unitCost);
    if (unitCost !== undefined && unitCostCents === null) return fail("VALIDATION", "unitCost");
    if (asExpense && unitCostCents === null) return fail("VALIDATION", "unitCost");
    // O Financeiro recusa gasto de R$ 100.000 ou mais; sem isto a transação inteira cairia como UNKNOWN
    if (asExpense && unitCostCents !== null && expenseTooBig(parsed.data.qty, unitCostCents))
      return fail("VALIDATION", "unitCost");
    input = { tenantId, productId, kind, qty: parsed.data.qty, unitCostCents, asExpense, createdBy: userId };
  }

  try {
    const r = await withTenant(tenantId, async (tx) => {
      const [found] = await tx
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.id, productId), eq(products.active, true)));
      return found ? addStockMove(tx, input) : null;
    });
    if (!r) return fail("NOT_FOUND");
    revalidatePath(PATH);
    if (r.expenseId) revalidatePath("/financeiro");
    return ok({ changed: r.moveId !== null, expense: r.expenseId !== null });
  } catch (e) {
    if (e instanceof CountAboveStockError) return fail("VALIDATION", "qty");
    return fail("UNKNOWN");
  }
}

// O nome e o tipo vêm da lista de sugestões, mas chegam do navegador: valem as mesmas regras do cadastro
const suggestionItems = z.array(productDraft).min(1).max(40);

/** Cadastra de uma vez os produtos marcados nas sugestões. Erro volta como `<índice>.price`. */
export async function addSuggestionsAction(
  _prev: ActionResult<{ count: number }> | null,
  fd: FormData,
): Promise<ActionResult<{ count: number }>> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(writable, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = writable;
  let raw: unknown;
  try {
    raw = JSON.parse(text(fd, "items") ?? "");
  } catch {
    return fail("VALIDATION");
  }
  const parsed = suggestionItems.safeParse(raw);
  if (!parsed.success) return fail("VALIDATION", fieldOf(parsed.error));
  // Confere o dinheiro antes de abrir a transação, para saber em qual item está o valor ruim
  for (const [i, item] of parsed.data.entries()) {
    if (item.price !== undefined && parseMoney(item.price) === null) return fail("VALIDATION", `${i}.price`);
    if (item.cost !== undefined && parseMoney(item.cost) === null) return fail("VALIDATION", `${i}.cost`);
  }
  try {
    await withTenant(tenantId, async (tx) => {
      for (const item of parsed.data) await createProduct(tx, tenantId, item);
    });
    revalidatePath(PATH);
    return ok({ count: parsed.data.length });
  } catch {
    return fail("UNKNOWN");
  }
}

export type HistoryRow = {
  kind: StockKind;
  qty: number;
  occurredAt: string;
  reason: string | null;
  createdByName: string | null;
};

/** Extrato do produto para a folha (carrega ao abrir, não na lista). */
export async function productHistoryAction(productId: string): Promise<ActionResult<HistoryRow[]>> {
  const { tenantId } = await requireTenant();
  const id = z.string().uuid().safeParse(productId);
  if (!id.success) return fail("VALIDATION");
  try {
    const rows = await withTenant(tenantId, (tx) => productHistory(tx, id.data, { limit: 30 }));
    return ok(rows.map((r) => ({ ...r, occurredAt: r.occurredAt.toISOString() })));
  } catch {
    return fail("UNKNOWN");
  }
}
