"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { staffAuthor } from "@/db/author";
import { withTenant } from "@/db/client";
import { appointments, clients, tenants } from "@/db/schema";
import { setStatus } from "@/features/appointments/core";
import { isAskedSlot } from "@/features/appointments/asked-slot";
import { effectiveEditNotice } from "@/features/messaging/reschedule-send";
import { mayEditAppointments } from "@/features/team/guard";
import { isDateStr, toInstant } from "@/lib/dates";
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
      // Mudou por fora (cancelado, concluído…): as mesmas regras dos botões do cartão, para não reviver nem repetir
      const aceita =
        p.data.para === "confirmed"
          ? horario.status === "pending_confirmation"
          : horario.status !== "cancelled" && horario.status !== "no_show";
      if (!aceita) return fail("CHANGED");
      const r = await ensaio(tx, (sp) => setStatus(sp, p.data.id, p.data.para, new Date(), me.userId, false));
      if (!r.ok) return r;
      const { wallet } = r.data;
      return ok({ horario, wallet, selo: seloDe(horario, wallet) });
    }, staffAuthor(me));
  } catch {
    return fail("UNKNOWN");
  }
}

const edicao = z.object({
  id: z.string().uuid(),
  date: z.string().refine(isDateStr),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});

/**
 * Antes do resumo de "Remarcar": a cliente pediu SAIR? O aviso sai mesmo sem a caixa? Mesma decisão que
 * `editAppointmentAction` toma ao gravar.
 */
export async function conferirEdicao(
  id: string,
  date: string,
  time: string,
): Promise<ActionResult<{ saiSozinho: boolean; optedOut: boolean }>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const p = edicao.safeParse({ id, date, time });
  if (!p.success) return fail("VALIDATION");
  const startsAt = toInstant(p.data.date, p.data.time);
  try {
    return await withTenant(me.tenantId, async (tx) => {
      if (!(await mayEditAppointments(tx, me, [p.data.id]))) return fail("FORBIDDEN");
      const [a] = await tx
        .select({ phone: clients.phoneE164, optedOutAt: clients.optedOutAt })
        .from(appointments)
        .innerJoin(clients, eq(clients.id, appointments.clientId))
        .where(eq(appointments.id, p.data.id));
      if (!a) return fail("NOT_FOUND");
      const [t] = await tx.select({ on: tenants.rescheduleNotice }).from(tenants).where(eq(tenants.id, me.tenantId));
      const sai =
        !!t?.on &&
        !!a.phone &&
        !a.optedOutAt &&
        startsAt > new Date() &&
        !(await isAskedSlot(tx, p.data.id, startsAt)) &&
        (await effectiveEditNotice(tx, me.tenantId, startsAt, "skip")) === "now";
      return ok({ saiSozinho: sai, optedOut: !!a.optedOutAt });
    });
  } catch {
    return fail("UNKNOWN");
  }
}
