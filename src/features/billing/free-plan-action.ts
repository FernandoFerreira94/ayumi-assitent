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
import { countActiveProfessionals, lockTenantPlan } from "./seats";
import { billingEnabledFor } from "./tenant-flag";
import { tenantInCourtesy } from "./view";

const input = z.object({ kind: z.enum(["individual", "empresa"]) });

/** Troca de plano sem pagamento: só enquanto a cobrança está desligada ou a conta está em cortesia. */
export async function setFreePlanAction(raw: { kind: unknown }): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "billing.manage")) return fail("FORBIDDEN");
  const p = input.safeParse(raw);
  if (!p.success) return fail("VALIDATION", "kind");
  const { tenantId } = me;
  const { kind } = p.data;
  try {
    if ((await billingEnabledFor(tenantId)) && !(await tenantInCourtesy(tenantId))) return fail("BILLING_UNAVAILABLE");
    const res = await withTenant(tenantId, async (tx): Promise<ActionResult> => {
      // Mesma trava de quem cria profissional: a equipe não cresce entre a contagem e a troca
      await lockTenantPlan(tx, tenantId);
      if (kind === "individual") {
        const team = await countActiveProfessionals(tx);
        if (team > 1) return fail("BILLING_SEATS_EXCEED", String(team));
      }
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
