import { z } from "zod";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { expenseCategories, expenses, recurringExpenses } from "@/db/schema";
import {
  CUSTOM_ICONS,
  CUSTOM_TINTS,
  MAX_CUSTOM,
  NAME_MAX,
  catalog,
  isBuiltin,
  type CustomCategoryRow,
  type ExpenseCat,
} from "./category-ui";

/** Categorias criadas pelo salão (RLS: só as do salão da transação). */
export const listCustomCategories = (tx: Tx): Promise<CustomCategoryRow[]> =>
  tx
    .select({
      id: expenseCategories.id,
      name: expenseCategories.name,
      tint: expenseCategories.tint,
      icon: expenseCategories.icon,
    })
    .from(expenseCategories)
    .orderBy(asc(expenseCategories.name));

/** Padrão + as do salão, prontas para a tela. */
export const loadCategories = async (tx: Tx): Promise<ExpenseCat[]> => catalog(await listCustomCategories(tx));

export const categoryNameInput = z.object({
  name: z
    .string()
    .trim()
    .transform((v) => v.replace(/\s+/g, " "))
    .pipe(z.string().min(1, "Dê um nome").max(NAME_MAX, `Até ${NAME_MAX} letras`)),
  tint: z.enum(CUSTOM_TINTS).default("blue"),
  icon: z.enum(CUSTOM_ICONS).default("sparkles"),
});
export type CategoryNameInput = z.output<typeof categoryNameInput>;

const uuid = z.string().uuid();

/** Uma categoria vale se for padrão ou criada por este salão (a RLS esconde a dos outros). */
export async function categoryExists(tx: Tx, id: string): Promise<boolean> {
  if (isBuiltin(id)) return true;
  if (!uuid.safeParse(id).success) return false;
  const [row] = await tx
    .select({ id: expenseCategories.id })
    .from(expenseCategories)
    .where(eq(expenseCategories.id, id));
  return !!row;
}

export type CategoryError = "DUPLICATE" | "LIMIT" | "NOT_FOUND";

/** Nome repetido com outra do salão ou com uma padrão (sem diferenciar maiúsculas). */
async function nameTaken(tx: Tx, name: string, exceptId?: string): Promise<boolean> {
  const lower = name.toLocaleLowerCase("pt-BR");
  if (catalog([]).some((c) => c.label.toLocaleLowerCase("pt-BR") === lower)) return true;
  const [row] = await tx
    .select({ id: expenseCategories.id })
    .from(expenseCategories)
    .where(
      exceptId
        ? and(sql`lower(${expenseCategories.name}) = ${lower}`, ne(expenseCategories.id, exceptId))
        : sql`lower(${expenseCategories.name}) = ${lower}`,
    );
  return !!row;
}

export async function insertCategory(
  tx: Tx,
  tenantId: string,
  v: CategoryNameInput,
): Promise<CustomCategoryRow | CategoryError> {
  const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(expenseCategories);
  if (n >= MAX_CUSTOM) return "LIMIT";
  if (await nameTaken(tx, v.name)) return "DUPLICATE";
  const [row] = await tx
    .insert(expenseCategories)
    .values({ tenantId, name: v.name, tint: v.tint, icon: v.icon })
    .returning({
      id: expenseCategories.id,
      name: expenseCategories.name,
      tint: expenseCategories.tint,
      icon: expenseCategories.icon,
    });
  return row;
}

/** Renomeia (e troca cor e desenho): o nome novo aparece em todo o histórico, porque o gasto guarda só o id. */
export async function renameCategory(tx: Tx, id: string, v: CategoryNameInput): Promise<true | CategoryError> {
  if (await nameTaken(tx, v.name, id)) return "DUPLICATE";
  const rows = await tx
    .update(expenseCategories)
    .set({ name: v.name, tint: v.tint, icon: v.icon })
    .where(eq(expenseCategories.id, id))
    .returning({ id: expenseCategories.id });
  return rows.length ? true : "NOT_FOUND";
}

/** Quantos gastos e despesas fixas usam a categoria (para a pergunta de excluir). */
export async function categoryUsage(tx: Tx, id: string): Promise<{ expenses: number; recurring: number }> {
  const [e] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(expenses)
    .where(eq(expenses.category, id));
  const [r] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(recurringExpenses)
    .where(eq(recurringExpenses.category, id));
  return { expenses: e.n, recurring: r.n };
}

/** Exclui uma categoria criada; os gastos e as fixas dela vão para `moveTo` antes (mesma transação). */
export async function removeCategory(tx: Tx, id: string, moveTo: string): Promise<true | CategoryError> {
  if (moveTo === id || !(await categoryExists(tx, moveTo))) return "NOT_FOUND";
  await tx.update(expenses).set({ category: moveTo }).where(eq(expenses.category, id));
  await tx
    .update(recurringExpenses)
    .set({ category: moveTo, updatedAt: new Date() })
    .where(eq(recurringExpenses.category, id));
  const rows = await tx
    .delete(expenseCategories)
    .where(eq(expenseCategories.id, id))
    .returning({ id: expenseCategories.id });
  return rows.length ? true : "NOT_FOUND";
}
