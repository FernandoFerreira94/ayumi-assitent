"use server";

import { isApiTokenShape } from "@/features/atalhos/token";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errInfo, log } from "@/lib/log";
import { requireTenant } from "@/lib/tenant";
import { issueWidgetToken, revokeWidgetToken } from "./server";

/** Chave do widget deste aparelho. A chave volta só aqui e vai direto para o plugin nativo. */
export async function linkWidget(): Promise<ActionResult<{ token: string }>> {
  const { tenantId, userId } = await requireTenant();
  try {
    return ok({ token: await issueWidgetToken({ tenantId, userId }) });
  } catch (e) {
    log("error", "widget_link_failed", errInfo(e));
    return fail("UNKNOWN");
  }
}

export async function unlinkWidget(token: unknown): Promise<ActionResult> {
  const { tenantId, userId } = await requireTenant();
  if (typeof token !== "string" || !isApiTokenShape(token)) return fail("VALIDATION");
  try {
    await revokeWidgetToken({ tenantId, userId }, token);
    return ok();
  } catch (e) {
    log("error", "widget_unlink_failed", errInfo(e));
    return fail("UNKNOWN");
  }
}
