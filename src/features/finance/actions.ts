"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { expenseInput, insertExpense, removeExpense, updateExpense } from "./expenses";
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
  const { tenantId } = await requireTenant();
  if (fd.get("repeat") === "on") return saveRecurring(tenantId, fd, null);
  const parsed = expenseInput.safeParse({
    spentOn: fd.get("spentOn") ?? "",
    amount: fd.get("amount") ?? "",
    category: fd.get("category") ?? "",
    note: fd.get("note") ?? undefined,
  });
  if (!parsed.success) return fail("VALIDATION", fieldOf(parsed.error));
  try {
    await withTenant(tenantId, (tx) => insertExpense(tx, tenantId, parsed.data));
    revalidatePath("/financeiro");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Muda um gasto lançado (num gasto de despesa fixa, só aquele mês). */
export async function editExpense(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { tenantId } = await requireTenant();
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
    const rows = await withTenant(tenantId, (tx) => updateExpense(tx, id.data, parsed.data));
    if (!rows.length) return fail("NOT_FOUND");
    revalidatePath("/financeiro");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

export async function deleteExpense(id: string): Promise<ActionResult> {
  const { tenantId } = await requireTenant();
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
    const found = await withTenant(tenantId, async (tx) =>
      id
        ? updateRecurring(tx, id, parsed.data, fd.get("alsoMonth") === "on" ? ym : null)
        : (await createRecurring(tx, tenantId, parsed.data, ym), true),
    );
    if (!found) return fail("NOT_FOUND");
    revalidatePath("/financeiro");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Edita uma despesa fixa (vale para os próximos meses; "alsoMonth" muda também o mês atual). */
export async function editRecurring(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { tenantId } = await requireTenant();
  const id = z.string().uuid().safeParse(fd.get("id"));
  if (!id.success) return fail("VALIDATION");
  return saveRecurring(tenantId, fd, id.data);
}

/** Pausar, retomar ou encerrar uma despesa fixa. */
export async function setRecurringStatus(id: string, status: RecurringStatus): Promise<ActionResult> {
  const { tenantId } = await requireTenant();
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
