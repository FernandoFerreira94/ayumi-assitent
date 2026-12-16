"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { professionals } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { canAs, ownAgendaId } from "@/features/team/permissions";
import { writableOrReadOnly } from "@/lib/writable";
import { saveHours } from "./core";
import type { Day } from "./slots";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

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
  // Pausa única para todos os dias abertos (o banco guarda por dia, para no futuro variar)
  const pauseOn = fd.get("break-on") === "on";
  const breakStart = String(fd.get("break-start") ?? "");
  const breakEnd = String(fd.get("break-end") ?? "");
  if (pauseOn && (!HHMM.test(breakStart) || !HHMM.test(breakEnd) || breakEnd <= breakStart))
    return fail("VALIDATION", "break");
  const week: Day[] = [];
  for (let i = 0; i < 7; i++) {
    if (fd.get(`open-${i}`) !== "on") {
      week.push(null);
      continue;
    }
    const opens = String(fd.get(`opens-${i}`) ?? "");
    const closes = String(fd.get(`closes-${i}`) ?? "");
    if (!HHMM.test(opens) || !HHMM.test(closes) || closes <= opens) return fail("VALIDATION", String(i));
    // Pausa fora do expediente desse dia é ignorada nele (ex.: sábado que fecha 12:00)
    const fits = pauseOn && breakStart >= opens && breakEnd <= closes;
    week.push({ opens, closes, breakStart: fits ? breakStart : null, breakEnd: fits ? breakEnd : null });
  }
  try {
    const saved = await withTenant(tenantId, async (tx) => {
      // A profissional escolhida precisa ser deste salão (RLS em `professionals`)
      if (
        picked &&
        !(await tx.select({ id: professionals.id }).from(professionals).where(eq(professionals.id, picked))).length
      )
        return false;
      await saveHours(tx, tenantId, week, professionalId);
      return true;
    });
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
