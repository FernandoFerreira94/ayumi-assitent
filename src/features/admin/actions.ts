"use server";

import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { logAdminAccess } from "./audit";
import { requireAdmin } from "./guard";
import { deleteOtherSessions } from "./sessions";

/** Encerra todas as outras sessões desta conta (outros aparelhos e navegadores). A atual continua. */
export async function endOtherSessions(): Promise<ActionResult<{ ended: number }>> {
  const { userId, sessionId } = await requireAdmin();
  try {
    const ended = await deleteOtherSessions(userId, sessionId);
    await logAdminAccess({ userId, action: "sessions_revoked", target: String(ended) });
    return ok({ ended });
  } catch (e) {
    log("warn", "admin_end_sessions_error", errCode(e));
    return fail("UNKNOWN");
  }
}
