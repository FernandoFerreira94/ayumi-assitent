import { z } from "zod";
import { and, asc, eq, gte, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { expenses, recurringExpenses } from "@/db/schema";
import { todayStr } from "@/lib/dates";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "./expenses";
import { shiftMonth } from "./period";

/**
 * Despesa fixa: um molde (nome, valor, categoria, dia do vencimento) que vira um gasto do mês sozinho.
 * Só lança o MÊS ATUAL: nunca meses passados (sem retroativo) nem futuros.
 */

export type RecurringStatus = "active" | "paused" | "ended";
export type RecurringRow = {
  id: string;
  name: string;
  amountCents: number;
  category: string;
  dueDay: number;
  status: RecurringStatus;
  lastMonth: string | null;
};

/** Último dia do mês "YYYY-MM" (28 a 31). */
export function lastDayOf(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Data do vencimento no mês: dia 31 em fevereiro cai no dia 28 (ou 29). */
export function dueDate(ym: string, dueDay: number): string {
  const d = Math.min(Math.max(1, Math.trunc(dueDay)), lastDayOf(ym));
  return `${ym}-${String(d).padStart(2, "0")}`;
}

/** Mês atual "YYYY-MM" no fuso do estúdio. */
export const currentMonth = (now = new Date()) => todayStr(now).slice(0, 7);

/** Texto do vencimento para a dona: "todo dia 5", "todo dia 31 (ou o último)". */
export const dueLabel = (dueDay: number) => `todo dia ${dueDay}${dueDay > 28 ? " (ou o último)" : ""}`;

/** Total por mês das fixas ativas. */
export const monthlyTotal = (rows: Pick<RecurringRow, "status" | "amountCents">[]) =>
  rows.filter((r) => r.status === "active").reduce((s, r) => s + r.amountCents, 0);

/** Todas as ativas já entraram no mês `ym`? */
export const allLaunched = (rows: Pick<RecurringRow, "status" | "lastMonth">[], ym: string) => {
  const active = rows.filter((r) => r.status === "active");
  return active.length > 0 && active.every((r) => (r.lastMonth ?? "") >= `${ym}-01`);
};

const money = z
  .string()
  .trim()
  .min(1)
  .transform((v) => Number(v.replace(/\./g, "").replace(",", ".")))
  .refine((n) => Number.isFinite(n) && n > 0 && n < 100000, "Valor inválido")
  .transform((n) => Math.round(n * 100));

export const recurringInput = z.object({
  name: z.string().trim().min(1, "Dê um nome").max(80),
  amount: money,
  category: z.enum(EXPENSE_CATEGORIES.map(([v]) => v) as [ExpenseCategory, ...ExpenseCategory[]]),
  dueDay: z.coerce.number().int().min(1).max(31),
});
export type RecurringInput = z.output<typeof recurringInput>;

const cols = {
  id: recurringExpenses.id,
  name: recurringExpenses.name,
  amountCents: recurringExpenses.amountCents,
  category: recurringExpenses.category,
  dueDay: recurringExpenses.dueDay,
  status: recurringExpenses.status,
  lastMonth: recurringExpenses.lastMonth,
};

/** Fixas do estúdio: ativas e pausadas primeiro (maior valor no topo), encerradas no fim. */
export const listRecurring = (tx: Tx): Promise<RecurringRow[]> =>
  tx
    .select(cols)
    .from(recurringExpenses)
    .orderBy(
      sql`case ${recurringExpenses.status} when 'ended' then 1 else 0 end`,
      sql`${recurringExpenses.amountCents} desc`,
      asc(recurringExpenses.name),
    );

const monthBounds = (ym: string) => [`${ym}-01`, `${shiftMonth(ym, 1)}-01`] as const;

/**
 * Lança no mês `ym` as fixas ativas que ainda não entraram nele. Idempotente: o UPDATE do cursor
 * (`last_month`) e o INSERT vão na mesma transação, e o UPDATE só pega quem está atrás do mês.
 * Duas rodadas ao mesmo tempo: a segunda espera a trava da linha e não acha mais nada.
 */
export async function launchMonth(tx: Tx, tenantId: string, ym: string): Promise<number> {
  const first = `${ym}-01`;
  const due = await tx
    .update(recurringExpenses)
    .set({ lastMonth: first, updatedAt: new Date() })
    .where(
      and(
        eq(recurringExpenses.status, "active"),
        or(isNull(recurringExpenses.lastMonth), lt(recurringExpenses.lastMonth, first)),
      ),
    )
    .returning(cols);
  if (!due.length) return 0;
  await tx.insert(expenses).values(
    due.map((r) => ({
      tenantId,
      spentOn: dueDate(ym, r.dueDay),
      amountCents: r.amountCents,
      category: r.category,
      note: r.name,
      recurringId: r.id,
    })),
  );
  return due.length;
}

/** Cria a fixa e já lança o mês atual (com a data do vencimento, mesmo que o dia já tenha passado). */
export async function createRecurring(tx: Tx, tenantId: string, v: RecurringInput, ym: string): Promise<string> {
  const [row] = await tx
    .insert(recurringExpenses)
    .values({ tenantId, name: v.name, amountCents: v.amount, category: v.category, dueDay: v.dueDay })
    .returning({ id: recurringExpenses.id });
  await launchMonth(tx, tenantId, ym);
  return row.id;
}

/**
 * Muda o molde (vale para os próximos meses). Com `alsoMonth`, atualiza também o gasto já lançado
 * naquele mês. Devolve false se a fixa não existe (ou é de outro estúdio).
 */
export async function updateRecurring(
  tx: Tx,
  id: string,
  v: RecurringInput,
  alsoMonth: string | null,
): Promise<boolean> {
  const [row] = await tx
    .update(recurringExpenses)
    .set({ name: v.name, amountCents: v.amount, category: v.category, dueDay: v.dueDay, updatedAt: new Date() })
    .where(eq(recurringExpenses.id, id))
    .returning({ id: recurringExpenses.id });
  if (!row) return false;
  if (alsoMonth) {
    const [from, to] = monthBounds(alsoMonth);
    await tx
      .update(expenses)
      .set({ amountCents: v.amount, category: v.category, note: v.name, spentOn: dueDate(alsoMonth, v.dueDay) })
      .where(and(eq(expenses.recurringId, id), gte(expenses.spentOn, from), lt(expenses.spentOn, to)));
  }
  return true;
}

/**
 * Pausar, retomar ou encerrar. Encerrada não volta. Retomar não lança meses que passaram pausados:
 * só o mês atual, se ainda não entrou.
 */
export async function setRecurringStatus(
  tx: Tx,
  tenantId: string,
  id: string,
  status: RecurringStatus,
  ym: string,
): Promise<boolean> {
  const [row] = await tx
    .update(recurringExpenses)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(recurringExpenses.id, id), ne(recurringExpenses.status, "ended")))
    .returning({ id: recurringExpenses.id });
  if (!row) return false;
  if (status === "active") await launchMonth(tx, tenantId, ym);
  return true;
}
