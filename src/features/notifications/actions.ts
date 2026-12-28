"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { markAllRead, markRead } from "@/features/messaging/store";
import { loadRescheduleOptions } from "@/features/appointments/actions";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { isTenantReadOnly, requireTenant } from "@/lib/tenant";
import { loadDetail, type AvisoDetail, type AvisoRef } from "./detail";

const avisoRef = z.union([z.object({ appointmentId: z.string().uuid() }), z.object({ clientId: z.string().uuid() })]);

/** O que o card aberto do sino mostra. Só lê: nada é marcado como visto. */
export async function loadAvisoDetail(ref: AvisoRef): Promise<ActionResult<AvisoDetail>> {
  const me = await requireTenant();
  const p = avisoRef.safeParse(ref);
  if (!p.success) return fail("VALIDATION");
  try {
    const res = await withTenant(me.tenantId, (tx) => loadDetail(tx, me, p.data, new Date()));
    if (!res.ok) return res;
    const a = res.data.appointment;
    // Só quem pediu outro horário tem um "horário pedido"; vale quando ainda está livre
    const options = a?.status === "reschedule_requested" ? await loadRescheduleOptions(a.id) : null;
    const exact = options?.ok ? options.data.options.find((o) => o.exact) : undefined;
    return ok({
      ...res.data,
      asked: exact ? { date: exact.date, time: exact.time } : null,
      readOnly: await isTenantReadOnly(me.tenantId),
    });
  } catch {
    return fail("UNKNOWN");
  }
}

/** Uma cliente: deslizar o aviso dela (ou tocar nele) marca as mensagens recebidas como lidas. */
export async function markClientAvisoRead(clientId: string): Promise<ActionResult> {
  const { tenantId } = await requireTenant();
  const id = z.string().uuid().safeParse(clientId);
  if (!id.success) return fail("VALIDATION");
  try {
    await withTenant(tenantId, (tx) => markRead(tx, id.data));
    revalidatePath("/", "layout");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** "Marcar todas como lidas": limpa os avisos de mensagens de uma vez. */
export async function markAllAvisosRead(): Promise<ActionResult> {
  const { tenantId } = await requireTenant();
  try {
    await withTenant(tenantId, (tx) => markAllRead(tx));
    revalidatePath("/", "layout");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}
