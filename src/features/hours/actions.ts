"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { professionals } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { canEditOwnHours } from "@/features/team/access";
import { canAs, ownAgendaId } from "@/features/team/permissions";
import { writableOrReadOnly } from "@/lib/writable";
import { saveHours } from "./core";
import { weekFromForm } from "./form";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function saveWorkingHours(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  // Profissional edita o próprio expediente; dona e gerente, o da profissional padrão (como sempre) ou, pela folha
  // da equipe (`professional-id`), o de uma profissional do salão
  const picked = fd.get("professional-id");
  if (picked != null && (typeof picked !== "string" || !UUID.test(picked))) return fail("VALIDATION");
  if (picked && !canAs(me, "team.manage")) return fail("FORBIDDEN");
  const professionalId = picked || ownAgendaId(me);
  if (!canAs(me, "agenda.edit", professionalId)) return fail("FORBIDDEN");
  const parsed = weekFromForm(fd);
  if (!parsed.ok) return parsed;
  const week = parsed.data;
  try {
    const saved = await withTenant(tenantId, async (tx) => {
      // A CLT não muda o próprio horário (a tela trava, mas quem chama a ação direto também para aqui)
      if (!picked && me.role === "professional" && professionalId) {
        const [own] = await tx
          .select({ bond: professionals.bond })
          .from(professionals)
          .where(eq(professionals.id, professionalId));
        if (!canEditOwnHours(me.role, own?.bond ?? null)) return "forbidden" as const;
      }
      // A profissional escolhida precisa ser deste salão (RLS em `professionals`)
      if (
        picked &&
        !(await tx.select({ id: professionals.id }).from(professionals).where(eq(professionals.id, picked))).length
      )
        return false;
      await saveHours(tx, tenantId, week, professionalId);
      return true;
    });
    if (saved === "forbidden") return fail("FORBIDDEN");
    if (!saved) return fail("NOT_FOUND");
    revalidatePath("/ajustes", "layout");
    revalidatePath("/vagas");
    revalidatePath("/agenda");
    revalidatePath("/calendario");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}
