"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant, type Tx } from "@/db/client";
import { canAs } from "@/features/team/permissions";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { writableOrReadOnly } from "@/lib/writable";
import { setHolidayOpen, setHolidaysOff } from "./core";

/** Só dona e gerente: o feriado vale para o estabelecimento todo. */
async function change(run: (tx: Tx, tenantId: string) => Promise<ActionResult>): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  try {
    const res = await withTenant(me.tenantId, (tx) => run(tx, me.tenantId));
    if (res.ok) for (const path of ["/agenda", "/calendario", "/vagas", "/ajustes"]) revalidatePath(path, "layout");
    return res;
  } catch {
    return fail("UNKNOWN");
  }
}

export async function saveHolidaysOff(on: boolean): Promise<ActionResult> {
  const p = z.boolean().safeParse(on);
  if (!p.success) return fail("VALIDATION");
  return change(async (tx, tenantId) => {
    await setHolidaysOff(tx, tenantId, p.data);
    return ok();
  });
}

export async function saveHolidayOpen(date: string, open: boolean): Promise<ActionResult> {
  const p = z.object({ date: z.iso.date(), open: z.boolean() }).safeParse({ date, open });
  if (!p.success) return fail("VALIDATION");
  return change((tx, tenantId) => setHolidayOpen(tx, tenantId, p.data.date, p.data.open));
}
