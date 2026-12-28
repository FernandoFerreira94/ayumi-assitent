"use server";

import { sql } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { requireTenant } from "@/lib/tenant";
import { canAs } from "@/features/team/permissions";
import { planKeySql } from "./plan-before";
import { PLAN_KEYS } from "./plan-change";

/** "Entendi" no aviso de mudança de plano. Se o plano mudou com o aviso aberto, o novo continua por mostrar. */
export async function dismissPlanNoticeAction(shown: unknown): Promise<ActionResult<null>> {
  const me = await requireTenant();
  if (!canAs(me, "billing.manage")) return fail("FORBIDDEN");
  const key = z.enum(PLAN_KEYS).safeParse(shown);
  if (!key.success) return fail("VALIDATION");
  try {
    await withTenant(me.tenantId, (tx) =>
      tx.execute(sql`update tenants t set plan_before = null where t.id = ${me.tenantId} and ${planKeySql} = ${key.data}`),
    );
    return ok(null);
  } catch (e) {
    log("error", "plan_notice_dismiss_failed", errCode(e));
    return fail("UNKNOWN");
  }
}
