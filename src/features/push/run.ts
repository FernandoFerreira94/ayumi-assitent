import "server-only";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { notifyPendencias, type PushRun } from "./core";
import type { PushPort } from "./port";
import { errCode } from "@/lib/log";
import { membersOf } from "@/features/team/membership";

export async function runPushPendencias(port: PushPort, now = new Date()): Promise<PushRun> {
  const all = await getDb().select({ id: tenants.id }).from(tenants);
  const total: PushRun = { sent: 0, removed: 0, failed: 0 };
  for (const t of all) {
    try {
      // Pendências são do salão todo: os aparelhos das profissionais ficam de fora
      const members = await membersOf(t.id).catch(() => undefined);
      const r = await withTenant(t.id, (tx) => notifyPendencias(tx, port, now, [], members));
      total.sent += r.sent;
      total.removed += r.removed;
      total.failed += r.failed;
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "push_tenant_failed", tenant: t.id, ...errCode(e) }));
      total.failed++;
    }
  }
  return total;
}
