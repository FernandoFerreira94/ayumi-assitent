import "server-only";
import { and, isNull } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { SYSTEM } from "@/db/author";
import { tenants } from "@/db/schema";
import { errCode, log } from "@/lib/log";
import { syncHolidays } from "./core";

/** Depois de mudar endereço ou localização. Falha aqui não derruba o salvamento: a rotina diária conserta. */
export async function syncHolidaysSafe(tenantId: string): Promise<void> {
  try {
    await withTenant(tenantId, (tx) => syncHolidays(tx, tenantId));
  } catch (e) {
    log("warn", "holidays_sync_failed", { tenant: tenantId, ...errCode(e) });
  }
}

/** Uma rodada para todos os estúdios (worker). Erro num deles não para os outros. */
export async function runHolidays(now = new Date()): Promise<{ added: number; removed: number; failed: number }> {
  const all = await getDb()
    .select({ id: tenants.id })
    .from(tenants)
    .where(and(isNull(tenants.readOnlySince), isNull(tenants.closedAt)));
  const total = { added: 0, removed: 0, failed: 0 };
  for (const t of all) {
    try {
      const r = await withTenant(t.id, (tx) => syncHolidays(tx, t.id, now), SYSTEM);
      total.added += r.added;
      total.removed += r.removed;
    } catch (e) {
      log("warn", "holidays_sync_failed", { tenant: t.id, ...errCode(e) });
      total.failed++;
    }
  }
  return total;
}
