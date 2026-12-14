"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { canAs } from "@/features/team/permissions";
import { writableOrReadOnly } from "@/lib/writable";
import {
  categoryExists,
  categoryNameInput,
  categoryUsage,
  insertCategory,
  listCustomCategories,
  removeCategory,
  renameCategory,
} from "./categories";
import type { CustomCategoryRow } from "./category-ui";
import { expenseInput, insertExpense, removeExpense, updateExpense } from "./expenses";
import { parseGoal, setMonthlyGoal } from "./goal";
import {
  createRecurring,
  currentMonth,
  recurringInput,
  setRecurringStatus as setStatus,
  updateRecurring,
  type RecurringStatus,
} from "./recurring";

const fieldOf = (e: z.ZodError) => String(e.issues[0]?.path[0] ?? "");

/** Lança um gasto. Com "Repetir todo mês" ligado, cria a despesa fixa (que já lança o mês atual). */
export async function createExpense(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (fd.get("repeat") === "on") return saveRecurring(tenantId, fd, null);
  const parsed = expenseInput.safeParse({
    spentOn: fd.get("spentOn") ?? "",
    amount: fd.get("amount") ?? "",
    category: fd.get("category") ?? "",
    note: fd.get("note") ?? undefined,
  });
  if (!parsed.success) return fail("VALIDATION", fieldOf(parsed.error));
  try {
    const saved = await withTenant(tenantId, async (tx) => {
      if (!(await categoryExists(tx, parsed.data.category))) return false;
      await insertExpense(tx, tenantId, parsed.data);
      return true;
    });
    if (!saved) return fail("VALIDATION", "category");
    revalidatePath("/financeiro");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Muda um gasto lançado (num gasto de despesa fixa, só aquele mês). */
export async function editExpense(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const id = z.string().uuid().safeParse(fd.get("id"));
  const parsed = expenseInput.safeParse({
    spentOn: fd.get("spentOn") ?? "",
    amount: fd.get("amount") ?? "",
    category: fd.get("category") ?? "",
    note: fd.get("note") ?? undefined,
  });
  if (!id.success) return fail("VALIDATION");
  if (!parsed.success) return fail("VALIDATION", fieldOf(parsed.error));
  try {
    const rows = await withTenant(tenantId, async (tx) =>
      (await categoryExists(tx, parsed.data.category)) ? updateExpense(tx, id.data, parsed.data) : null,
    );
    if (!rows) return fail("VALIDATION", "category");
    if (!rows.length) return fail("NOT_FOUND");
    revalidatePath("/financeiro");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

export async function deleteExpense(id: string): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const p = z.string().uuid().safeParse(id);
  if (!p.success) return fail("VALIDATION");
  try {
    await withTenant(tenantId, (tx) => removeExpense(tx, p.data));
    revalidatePath("/financeiro");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

async function saveRecurring(tenantId: string, fd: FormData, id: string | null): Promise<ActionResult> {
  const parsed = recurringInput.safeParse({
    name: fd.get("name") ?? fd.get("note") ?? "",
    amount: fd.get("amount") ?? "",
    category: fd.get("category") ?? "",
    dueDay: fd.get("dueDay") ?? "",
  });
  if (!parsed.success) return fail("VALIDATION", fieldOf(parsed.error));
  const ym = currentMonth();
  try {
    const found = await withTenant(tenantId, async (tx) => {
      if (!(await categoryExists(tx, parsed.data.category))) return "category" as const;
      return id
        ? updateRecurring(tx, id, parsed.data, fd.get("alsoMonth") === "on" ? ym : null)
        : (await createRecurring(tx, tenantId, parsed.data, ym), true);
    });
    if (found === "category") return fail("VALIDATION", "category");
    if (!found) return fail("NOT_FOUND");
    revalidatePath("/financeiro");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Edita uma despesa fixa (vale para os próximos meses; "alsoMonth" muda também o mês atual). */
export async function editRecurring(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const id = z.string().uuid().safeParse(fd.get("id"));
  if (!id.success) return fail("VALIDATION");
  return saveRecurring(tenantId, fd, id.data);
}

/** Pausar, retomar ou encerrar uma despesa fixa. */
export async function setRecurringStatus(id: string, status: RecurringStatus): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const p = z
    .object({ id: z.string().uuid(), status: z.enum(["active", "paused", "ended"]) })
    .safeParse({ id, status });
  if (!p.success) return fail("VALIDATION");
  try {
    const found = await withTenant(tenantId, (tx) => setStatus(tx, tenantId, p.data.id, p.data.status, currentMonth()));
    if (!found) return fail("NOT_FOUND");
    revalidatePath("/financeiro");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

const categoryFail = (e: "DUPLICATE" | "LIMIT" | "NOT_FOUND") =>
  e === "DUPLICATE" ? fail("NAME_TAKEN", "name") : e === "LIMIT" ? fail("EXPENSE_CATEGORY_LIMIT") : fail("NOT_FOUND");

/** Cria uma categoria de gasto do salão, de dentro do seletor (a folha não fecha). */
export async function createCategory(
  name: string,
  tint: string,
  icon: string,
): Promise<ActionResult<CustomCategoryRow>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const p = categoryNameInput.safeParse({ name, tint, icon });
  if (!p.success) return fail("VALIDATION", "name");
  try {
    const row = await withTenant(tenantId, (tx) => insertCategory(tx, tenantId, p.data));
    if (typeof row === "string") return categoryFail(row);
    revalidatePath("/financeiro");
    return ok(row);
  } catch {
    return fail("UNKNOWN");
  }
}

/** Renomeia ou troca cor e desenho de uma categoria criada (vale para todo o histórico). */
export async function editCategory(id: string, name: string, tint: string, icon: string): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const i = z.string().uuid().safeParse(id);
  const p = categoryNameInput.safeParse({ name, tint, icon });
  if (!i.success) return fail("VALIDATION");
  if (!p.success) return fail("VALIDATION", "name");
  try {
    const r = await withTenant(tenantId, (tx) => renameCategory(tx, i.data, p.data));
    if (r !== true) return categoryFail(r);
    revalidatePath("/financeiro");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Quantos gastos e fixas usam a categoria (a folha pergunta para onde mover antes de excluir). */
export async function getCategoryUsage(id: string): Promise<ActionResult<{ expenses: number; recurring: number }>> {
  const { tenantId } = await requireTenant();
  const i = z.string().uuid().safeParse(id);
  if (!i.success) return fail("VALIDATION");
  try {
    return ok(await withTenant(tenantId, (tx) => categoryUsage(tx, i.data)));
  } catch {
    return fail("UNKNOWN");
  }
}

/** Exclui uma categoria criada, movendo os gastos e as fixas dela para `moveTo` (padrão: Outros). */
export async function deleteCategory(id: string, moveTo = "outros"): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = me;
  const p = z.object({ id: z.string().uuid(), moveTo: z.string().min(1).max(40) }).safeParse({ id, moveTo });
  if (!p.success) return fail("VALIDATION");
  try {
    const r = await withTenant(tenantId, (tx) => removeCategory(tx, p.data.id, p.data.moveTo));
    if (r !== true) return categoryFail(r);
    revalidatePath("/financeiro");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Categorias criadas pelo salão, para os seletores fora do Financeiro (ex.: atalho do Painel). */
export async function listCategories(): Promise<ActionResult<CustomCategoryRow[]>> {
  const { tenantId } = await requireTenant();
  try {
    return ok(await withTenant(tenantId, (tx) => listCustomCategories(tx)));
  } catch {
    return fail("UNKNOWN");
  }
}

/** Define a meta de ganhos do mês (campo "goal" em reais); vazio remove a meta. */
export async function saveMonthlyGoal(fd: FormData): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(writable, "finance.salon")) return fail("FORBIDDEN");
  const { tenantId } = writable;
  const goal = parseGoal(String(fd.get("goal") ?? ""));
  if (goal === null) return fail("VALIDATION", "goal");
  try {
    await withTenant(tenantId, (tx) => setMonthlyGoal(tx, tenantId, goal ?? null));
    revalidatePath("/financeiro");
    revalidatePath("/agenda");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}
