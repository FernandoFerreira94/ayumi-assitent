"use server";

import { z } from "zod";
import { staffAuthor } from "@/db/author";
import { withTenant } from "@/db/client";
import { setStatus } from "@/features/appointments/core";
import { mayEditAppointments } from "@/features/team/guard";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { writableOrReadOnly } from "@/lib/writable";
import { ensaio, lerHorario, seloDe, type ConferenciaHorario } from "./server";

const input = z.object({ id: z.string().uuid(), para: z.enum(["confirmed", "cancelled", "no_show"]) });

/** Resumo para a tela de conferência: o mesmo `setStatus` que grava, rodado e desfeito. Nada sai do banco. */
export async function conferirHorario(
  id: string,
  para: "confirmed" | "cancelled" | "no_show",
): Promise<ActionResult<ConferenciaHorario>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const p = input.safeParse({ id, para });
  if (!p.success) return fail("VALIDATION");
  try {
    return await withTenant(me.tenantId, async (tx) => {
      if (!(await mayEditAppointments(tx, me, [p.data.id]))) return fail("FORBIDDEN");
      const horario = await lerHorario(tx, p.data.id);
      if (!horario) return fail("NOT_FOUND");
      const r = await ensaio(tx, (sp) => setStatus(sp, p.data.id, p.data.para, new Date(), me.userId, false));
      if (!r.ok) return r;
      const { wallet } = r.data;
      return ok({ horario, wallet, selo: seloDe(horario, wallet) });
    }, staffAuthor(me));
  } catch {
    return fail("UNKNOWN");
  }
}
