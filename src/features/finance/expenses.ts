import { z } from "zod";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { expenses } from "@/db/schema";
import { isDateStr } from "@/lib/dates";
import { topSlices, type Slice } from "./summary";

export const EXPENSE_CATEGORIES = [
  ["produtos", "Produtos"],
  ["aluguel", "Aluguel"],
  ["contas", "Contas"],
  ["equipe", "Equipe"],
  ["marketing", "Marketing"],
  ["outros", "Outros"],
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number][0];
export const categoryLabel = (id: string) => EXPENSE_CATEGORIES.find(([v]) => v === id)?.[1] ?? "Outros";

export const expenseInput = z.object({
  spentOn: z.string().refine(isDateStr, "Data inválida"),
  // aceita "150" ou "150,50"; precisa ser maior que zero
  amount: z
    .string()
    .trim()
    .min(1)
    .transform((v) => Number(v.replace(/\./g, "").replace(",", ".")))
    .refine((n) => Number.isFinite(n) && n > 0 && n < 100000, "Valor inválido")
    .transform((n) => Math.round(n * 100)),
  category: z.enum(EXPENSE_CATEGORIES.map(([v]) => v) as [ExpenseCategory, ...ExpenseCategory[]]),
  note: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((v) => v || undefined),
});
export type ExpenseInput = z.output<typeof expenseInput>;

export type ExpenseRow = {
  id: string;
  spentOn: string;
  amountCents: number;
  category: string;
  note: string | null;
  /** Lançado por uma despesa fixa */
  recurringId: string | null;
};

/** Gastos com data entre `from` (inclusive) e `to` (exclusivo), YYYY-MM-DD; os mais recentes primeiro. */
export const listExpenses = (tx: Tx, from: string, to: string): Promise<ExpenseRow[]> =>
  tx
    .select({
      id: expenses.id,
      spentOn: expenses.spentOn,
      amountCents: expenses.amountCents,
      category: expenses.category,
      note: expenses.note,
      recurringId: expenses.recurringId,
    })
    .from(expenses)
    .where(and(gte(expenses.spentOn, from), lt(expenses.spentOn, to)))
    .orderBy(desc(expenses.spentOn), desc(expenses.createdAt));

export const insertExpense = (tx: Tx, tenantId: string, v: ExpenseInput) =>
  tx.insert(expenses).values({
    tenantId,
    spentOn: v.spentOn,
    amountCents: v.amount,
    category: v.category,
    note: v.note ?? null,
  });

/** Muda um gasto já lançado (num gasto de despesa fixa, só aquele mês; o molde não muda). */
export const updateExpense = (tx: Tx, id: string, v: ExpenseInput) =>
  tx
    .update(expenses)
    .set({ spentOn: v.spentOn, amountCents: v.amount, category: v.category, note: v.note ?? null })
    .where(eq(expenses.id, id))
    .returning({ id: expenses.id });

export const removeExpense = (tx: Tx, id: string) =>
  tx.delete(expenses).where(eq(expenses.id, id)).returning({ id: expenses.id });

export type ExpenseGroup = { category: string; label: string; cents: number; rows: ExpenseRow[] };

/** Gastos agrupados por categoria, a de maior total primeiro (lista em acordeão do Financeiro). */
export function groupByCategory(rows: ExpenseRow[]): ExpenseGroup[] {
  const by = new Map<string, ExpenseGroup>();
  for (const r of rows) {
    const key = EXPENSE_CATEGORIES.some(([v]) => v === r.category) ? r.category : "outros";
    const g = by.get(key) ?? { category: key, label: categoryLabel(key), cents: 0, rows: [] };
    g.cents += r.amountCents;
    g.rows.push(r);
    by.set(key, g);
  }
  return [...by.values()].sort((a, b) => b.cents - a.cents);
}

/** Pizza dos gastos por categoria, no mesmo formato da dos serviços (até 5 fatias + Outros). */
export function expenseSlices(rows: Pick<ExpenseRow, "category" | "amountCents">[]): Slice[] {
  const by = new Map<string, number>();
  for (const r of rows) by.set(categoryLabel(r.category), (by.get(categoryLabel(r.category)) ?? 0) + r.amountCents);
  return topSlices([...by].map(([name, cents]) => ({ name, cents })).sort((a, b) => b.cents - a.cents));
}
