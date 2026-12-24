"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { setAccountPlan } from "./account-plan-core";
import { logAdminAccess } from "./audit";
import { requireAdmin } from "./guard";

const input = z.object({ tenantId: z.uuid(), plan: z.enum(["individual", "empresa"]) });

/** Só o admin muda o plano de uma conta. O registro guarda a conta e o plano novo. */
export async function setAccountPlanAdminAction(raw: { tenantId: unknown; plan: unknown }): Promise<ActionResult<null>> {
  const { userId } = await requireAdmin();
  const p = input.safeParse(raw);
  if (!p.success) return fail("VALIDATION");
  const { tenantId, plan } = p.data;
  try {
    const r = await setAccountPlan(getDb(), tenantId, plan);
    if (r === "not_found") return fail("NOT_FOUND");
    if (r === "team") return fail("ADMIN_PLAN_TEAM");
    await logAdminAccess({ userId, action: "account_plan_set", target: `${tenantId}:${plan}` });
    revalidatePath("/", "layout");
    return ok(null);
  } catch (e) {
    log("error", "admin_account_plan_failed", errCode(e));
    return fail("UNKNOWN");
  }
}
