"use server";

import { issueDeviceToken, revokeDeviceToken } from "@/features/atalhos/device-key";
import { isApiTokenShape } from "@/features/atalhos/token";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errInfo, log } from "@/lib/log";
import { requireTenant } from "@/lib/tenant";

/** Chave da Siri deste aparelho. A chave volta só aqui e vai direto para o plugin nativo. */
export async function linkSiri(): Promise<ActionResult<{ token: string }>> {
  const { tenantId, userId } = await requireTenant();
  try {
    return ok({ token: await issueDeviceToken({ tenantId, userId }, "siri") });
  } catch (e) {
    log("error", "siri_link_failed", errInfo(e));
    return fail("UNKNOWN");
  }
}

export async function unlinkSiri(token: unknown): Promise<ActionResult> {
  const { tenantId, userId } = await requireTenant();
  if (typeof token !== "string" || !isApiTokenShape(token)) return fail("VALIDATION");
  try {
    await revokeDeviceToken({ tenantId, userId }, "siri", token);
    return ok();
  } catch (e) {
    log("error", "siri_unlink_failed", errInfo(e));
    return fail("UNKNOWN");
  }
}
