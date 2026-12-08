"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";

/** Ajustes > Mensagens > Saldo do pacote: liga ou desliga o aviso automático das 10h (padrão desligado). */
export async function savePackageNudge(input: { on: boolean }): Promise<ActionResult> {
  const { tenantId } = await requireTenant();
  const p = z.object({ on: z.boolean() }).safeParse(input);
  if (!p.success) return fail("VALIDATION");
  try {
    await withTenant(tenantId, (tx) =>
      tx.update(tenants).set({ packageNudgeOn: p.data.on }).where(eq(tenants.id, tenantId)),
    );
    revalidatePath("/ajustes", "layout");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}
