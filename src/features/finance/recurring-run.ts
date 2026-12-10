import "server-only";
import { and, isNull } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { errCode, log } from "@/lib/log";
import { isTenantReadOnly } from "@/lib/read-only";
import { currentMonth, launchMonth } from "./recurring";

/**
 * Ao abrir o Financeiro no mês atual: garante as fixas do mês mesmo se o worker estiver parado.
 * Falha aqui não derruba a tela (o worker tenta de novo).
 */
export async function launchRecurringOnOpen(tenantId: string, now = new Date()): Promise<void> {
  // Conta só para consulta: abrir a tela não escreve nada
  if (await isTenantReadOnly(tenantId).catch(() => false)) return;
  await withTenant(tenantId, (tx) => launchMonth(tx, tenantId, currentMonth(now))).catch((e) =>
    log("warn", "recurring_open_failed", { tenant: tenantId, ...errCode(e) }),
  );
}

/** Uma rodada para todos os estúdios (worker, todo dia 00:10 BRT). Erro num estúdio não para os outros. */
export async function runRecurringExpenses(now = new Date()): Promise<{ launched: number; failed: number }> {
  const ym = currentMonth(now);
  const all = await getDb().select({ id: tenants.id }).from(tenants).where(and(isNull(tenants.readOnlySince), isNull(tenants.closedAt)));
  const total = { launched: 0, failed: 0 };
  for (const t of all) {
    try {
      total.launched += await withTenant(t.id, (tx) => launchMonth(tx, t.id, ym));
    } catch (e) {
      log("warn", "recurring_tenant_failed", { tenant: t.id, ...errCode(e) });
      total.failed++;
    }
  }
  return total;
}
