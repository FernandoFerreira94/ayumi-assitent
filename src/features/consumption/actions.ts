"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { staffAuthor } from "@/db/author";
import { withTenant } from "@/db/client";
import { appointments } from "@/db/schema";
import type { SyncResult } from "@/features/google/sync";
import { syncAppointmentSafe } from "@/features/google/server";
import { listProducts } from "@/features/products/core";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import { mayActOnAppointment } from "@/features/team/appointment-access";
import { concludeWithProducts } from "./conclude";
import { getRecipe, saveRecipe } from "./core";
import { canEditRecipe } from "./recipe-access";
import { recipeToItems, usedItemsDraft } from "./rules";

export type PickProduct = { id: string; name: string; priceCents: number | null; stock: number; category: string | null };
export type PreItem = { productId: string; qty: number; kind: "client" | "salon"; origin: "manual" | "recipe" };

/** O que a folha de concluir precisa: produtos ativos para escolher e a receita do serviço já como sugestão. */
export async function loadConcludeSheet(
  appointmentId: string,
): Promise<ActionResult<{ products: PickProduct[]; suggested: PreItem[] }>> {
  const { tenantId } = await requireTenant();
  const id = z.string().uuid().safeParse(appointmentId);
  if (!id.success) return fail("VALIDATION");
  try {
    return await withTenant(tenantId, async (tx) => {
      const [appt] = await tx
        .select({ serviceId: appointments.serviceId })
        .from(appointments)
        .where(eq(appointments.id, id.data));
      if (!appt) return fail("NOT_FOUND");
      const list = await listProducts(tx);
      const recipe = await getRecipe(tx, appt.serviceId);
      const info = new Map(list.map((p) => [p.id, { active: p.active, archived: !p.active, priceCents: p.priceCents }]));
      const suggested = recipeToItems(recipe, info).map(({ productId, qty, kind, origin }) => ({
        productId,
        qty,
        kind,
        origin,
      }));
      return ok({
        products: list.map((p) => ({ id: p.id, name: p.name, priceCents: p.priceCents, stock: p.stock, category: p.category })),
        suggested,
      });
    });
  } catch {
    return fail("UNKNOWN");
  }
}

/** Conclui o horário já lançando os produtos usados. Sem produtos é o mesmo que concluir. */
export async function concludeWithProductsAction(
  appointmentId: string,
  items: PreItem[],
): Promise<ActionResult<{ debited: number; pendingClient: number; sync: SyncResult }>> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId, userId } = writable;
  const id = z.string().uuid().safeParse(appointmentId);
  const lines = usedItemsDraft.safeParse(items);
  if (!id.success || !lines.success) return fail("VALIDATION", lines.success ? undefined : "qty");
  try {
    if (!(await mayActOnAppointment(writable, id.data))) return fail("FORBIDDEN");
    const res = await withTenant(
      tenantId,
      (tx) => concludeWithProducts(tx, { tenantId, appointmentId: id.data, lines: lines.data, userId }),
      staffAuthor(writable),
    );
    if (!res.ok) return res;
    for (const path of ["/agenda", "/agendamentos", "/calendario", "/pendencias", "/clientes", "/produtos"])
      revalidatePath(path);
    return ok({ ...res.data, sync: await syncAppointmentSafe(tenantId, id.data) });
  } catch {
    return fail("UNKNOWN");
  }
}

export type RecipeData = { products: PickProduct[]; recipe: { productId: string; qty: number; kind: "client" | "salon" }[]; canEdit: boolean };

/** Receita do serviço e os produtos para escolher (tela de editar serviço). */
export async function loadRecipeAction(serviceId: string): Promise<ActionResult<RecipeData>> {
  const { tenantId, userId } = await requireTenant();
  const id = z.string().uuid().safeParse(serviceId);
  if (!id.success) return fail("VALIDATION");
  try {
    const canEdit = await canEditRecipe(userId, tenantId);
    return await withTenant(tenantId, async (tx) => {
      const list = await listProducts(tx);
      const recipe = await getRecipe(tx, id.data);
      return ok({
        products: list.map((p) => ({ id: p.id, name: p.name, priceCents: p.priceCents, stock: p.stock, category: p.category })),
        recipe: recipe.map(({ productId, qty, kind }) => ({ productId, qty, kind })),
        canEdit,
      });
    });
  } catch {
    return fail("UNKNOWN");
  }
}

const recipeRows = z
  .array(z.object({ productId: z.string().uuid(), qty: z.number().int().min(1).max(99), kind: z.enum(["client", "salon"]) }))
  .max(30);

/** Salva a receita do serviço (só dono). A receita é só sugestão ao concluir: nunca lança sozinha. */
export async function saveRecipeAction(
  serviceId: string,
  rows: { productId: string; qty: number; kind: "client" | "salon" }[],
): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId, userId } = writable;
  const id = z.string().uuid().safeParse(serviceId);
  const parsed = recipeRows.safeParse(rows);
  if (!id.success || !parsed.success) return fail("VALIDATION");
  if (!(await canEditRecipe(userId, tenantId))) return fail("NOT_ALLOWED");
  try {
    await withTenant(tenantId, (tx) => saveRecipe(tx, tenantId, id.data, parsed.data));
    revalidatePath("/servicos");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}
