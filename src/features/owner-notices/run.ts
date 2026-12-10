import "server-only";
import { and, isNull } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import type { PushPort } from "@/features/push/port";
import { holidayGreetingAi, weekPlanAi } from "./ai";
import { runTenantNotices, type NoticeDeps } from "./core";
import { mascotsOf } from "./mascots";
import { membersOf } from "@/features/team/membership";
import { errCode } from "@/lib/log";

const AI: NoticeDeps["ai"] = { weekPlan: weekPlanAi, holidayGreeting: holidayGreetingAi };

/** Uma rodada de avisos do dia para todos os estúdios. Erro de um não para os outros. */
export async function runOwnerNotices(push: PushPort, now = new Date()) {
  const all = await getDb()
    .select({
      id: tenants.id,
      name: tenants.name,
      ownerName: tenants.ownerName,
      city: tenants.city,
      state: tenants.state,
      latitude: tenants.latitude,
      longitude: tenants.longitude,
    })
    .from(tenants)
    .where(and(isNull(tenants.readOnlySince), isNull(tenants.closedAt)));
  const total = { sent: 0, removed: 0, failed: 0, kinds: [] as string[] };
  for (const t of all) {
    try {
      const mascots = await mascotsOf(t.id).catch(() => ({}));
      // Se a lista de logins falhar, o aviso sai no formato do salão para todos (melhor que perder o dia)
      const found = await membersOf(t.id).catch(() => []);
      const members = found.length ? found : undefined;
      const r = await withTenant(t.id, (tx) => runTenantNotices(tx, t.id, push, now, t, { ai: AI, mascots, members }));
      total.sent += r.sent;
      total.removed += r.removed;
      total.failed += r.failed;
      total.kinds.push(...r.kinds);
    } catch (e) {
      console.error(
        JSON.stringify({ level: "error", msg: "owner_notices_tenant_failed", tenant: t.id, ...errCode(e) }),
      );
      total.failed++;
    }
  }
  return total;
}
