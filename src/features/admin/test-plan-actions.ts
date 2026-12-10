"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { logAdminAccess } from "./audit";
import { requireAdmin } from "./guard";
import { setTestPlan } from "./test-plan-core";
import { testPlanSchema } from "./test-plan-rules";

/** Admin escolhe o plano de teste de uma conta (ou desliga o teste). Só ela passa a ver as telas de cobrança. */
export async function setTestPlanAdminAction(input: { tenantId: unknown; state: unknown }): Promise<ActionResult<null>> {
  const { userId } = await requireAdmin();
  const p = testPlanSchema.safeParse(input);
  if (!p.success) return fail("VALIDATION");
  try {
    const r = await setTestPlan(getDb(), p.data.tenantId, p.data.state, new Date());
    if (r === "not_found") return fail("NOT_FOUND");
    if (r === "real_subscription") return fail("NOT_ALLOWED");
    await logAdminAccess({ userId, action: "test_plan_set", target: p.data.tenantId });
    revalidatePath("/", "layout");
    return ok(null);
  } catch (e) {
    log("error", "admin_test_plan_failed", errCode(e));
    return fail("UNKNOWN");
  }
}
