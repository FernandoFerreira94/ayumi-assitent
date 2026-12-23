"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { appointments, professionals, tenants } from "@/db/schema";
import { mayEditAppointments } from "@/features/team/guard";
import { todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { requireTenant } from "@/lib/tenant";
import { listEvents } from "./store";
import { historyEntry, type HistoryEntry } from "./text";

export type HistoryView = { entries: HistoryEntry[]; noRecordBefore: string | null };

/** "23/12/2026" no fuso do estúdio. */
const fullDate = (d: Date) => todayStr(d).split("-").reverse().join("/");

/** Histórico do cartão, do mais novo para o mais antigo. Só leitura: conta em "só consulta" também abre. */
export async function loadAppointmentHistory(id: string): Promise<ActionResult<HistoryView>> {
  const me = await requireTenant();
  if (!z.uuid().safeParse(id).success) return fail("VALIDATION");
  try {
    return await withTenant(me.tenantId, async (tx) => {
      const [found] = await tx.select({ id: appointments.id }).from(appointments).where(eq(appointments.id, id));
      if (!found) return fail("NOT_FOUND");
      if (!(await mayEditAppointments(tx, me, [id]))) return fail("FORBIDDEN");
      const rows = await listEvents(tx, id);
      const pros = await tx.select({ id: professionals.id, name: professionals.displayName }).from(professionals);
      const names = new Map(pros.map((p) => [p.id, p.name]));
      // Horário anterior ao histórico: o que há pode estar incompleto
      let noRecordBefore: string | null = null;
      if (!rows.some((r) => r.kind === "created")) {
        const [t] = await tx.select({ since: tenants.historySince }).from(tenants).where(eq(tenants.id, me.tenantId));
        noRecordBefore = `Sem registro antes de ${fullDate(t!.since)}`;
      }
      return ok({ entries: rows.reverse().map((r) => historyEntry(r, names)), noRecordBefore });
    });
  } catch (e) {
    log("error", "appointment_history_load_failed", errCode(e));
    return fail("UNKNOWN");
  }
}
