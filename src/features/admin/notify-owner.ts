import { notifyAdmins } from "@/features/admin/alerts";
import { sendNtfy } from "@/features/admin/ntfy";
import type { PushPayload } from "@/features/push/port";
import { pushFromEnv } from "@/features/push/webpush";

/**
 * Avisa o dono pelos dois caminhos ao mesmo tempo (push do app e ntfy): se um cair, o outro ainda chega.
 * Nunca lança: aviso que falha não pode derrubar quem chamou.
 */
export async function notifyOwner(
  payload: PushPayload,
  opts?: { tags?: string; priority?: "high" },
): Promise<{ ntfy: boolean; pushed: boolean }> {
  const push = pushFromEnv();
  const [ntfy, pushed] = await Promise.all([
    sendNtfy(payload, undefined, undefined, opts).catch(() => false),
    push ? notifyAdmins(push, payload).then((r) => r.sent > 0, () => false) : false,
  ]);
  return { ntfy, pushed };
}
