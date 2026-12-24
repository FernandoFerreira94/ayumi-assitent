"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { canAs } from "@/features/team/permissions";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { writableOrReadOnly } from "@/lib/writable";
import { lockTenantPlan } from "./seats";
import { freeEmpresaClosed } from "./tenant-flag";
import { liveSubscription, loadSubscriptions, tenantInCourtesy } from "./view";

const input = z.object({ kind: z.literal("empresa") });

/**
 * Ir para o Empresa sem pagar: só enquanto a ida grátis está aberta (`freeEmpresaClosed`) ou a conta está em cortesia,
 * e sem assinatura vigente (com ela, o plano segue o que é pago).
 */
export async function setFreePlanAction(raw: { kind: unknown }): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "billing.manage")) return fail("FORBIDDEN");
  const p = input.safeParse(raw);
  if (!p.success) return fail("VALIDATION", "kind");
  const { tenantId } = me;
  const { kind } = p.data;
  try {
    if ((await freeEmpresaClosed(tenantId)) && !(await tenantInCourtesy(tenantId))) return fail("BILLING_UNAVAILABLE");
    const res = await withTenant(tenantId, async (tx): Promise<ActionResult> => {
      // Mesma trava de quem cria profissional e de quem mexe no plano
      await lockTenantPlan(tx, tenantId);
      if (liveSubscription(await loadSubscriptions(tx, tenantId))) return fail("BILLING_UNAVAILABLE");
      await tx.update(tenants).set({ plan: kind }).where(eq(tenants.id, tenantId));
      return ok();
    });
    if (res.ok) revalidatePath("/", "layout");
    return res;
  } catch (e) {
    log("error", "billing_free_plan_failed", { tenantId, ...errCode(e) });
    return fail("UNKNOWN");
  }
}
