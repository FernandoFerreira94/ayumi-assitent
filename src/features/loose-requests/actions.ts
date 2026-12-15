"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { mayActOnAppointment } from "@/features/team/appointment-access";
import { ownAgendaId } from "@/features/team/permissions";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import { keepLooseRequest, listLooseRequests, type LooseRequest } from "./core";

/** Alerta ao abrir o app: pedidos de remarcar/cancelar por mensagem solta que esperam a profissional. */
export async function loadLooseRequests(): Promise<ActionResult<LooseRequest[]>> {
  const me = await requireTenant();
  try {
    return ok(await withTenant(me.tenantId, (tx) => listLooseRequests(tx, new Date(), ownAgendaId(me))));
  } catch {
    return fail("UNKNOWN");
  }
}

export async function keepLooseRequestAction(id: string): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const p = z.string().uuid().safeParse(id);
  if (!p.success) return fail("VALIDATION");
  try {
    if (!(await mayActOnAppointment(writable, p.data))) return fail("FORBIDDEN");
    const kept = await withTenant(writable.tenantId, (tx) => keepLooseRequest(tx, p.data));
    if (!kept) return fail("NOT_FOUND");
    revalidatePath("/agenda");
    revalidatePath("/pendencias");
    return ok(undefined);
  } catch {
    return fail("UNKNOWN");
  }
}
