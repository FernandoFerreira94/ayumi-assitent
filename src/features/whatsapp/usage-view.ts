import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { tenants } from "@/db/schema";
import { packValidUntil } from "@/features/billing/packs";
import { billingEnabledFor } from "@/features/billing/tenant-flag";
import { waLevel, waMonth, type WaLevel } from "@/features/billing/wa-balance";
import { paidByBubbly, type WaTenant } from "@/features/messaging/provider";
import { loadWaBalance } from "@/features/messaging/usage";
import { todayStr } from "@/lib/dates";
import type { UsagePause } from "./usage-text";

export type UsageView = {
  level: WaLevel;
  used: number;
  limit: number;
  packLimit: number;
  packCount: number;
  /** Último dia em que o primeiro pacote vale, "2027-01-31" */
  packLastDay: string | null;
  month: string; // "2026-12"
  paused: UsagePause | null;
  canBuy: boolean;
  /** Último dia de um pacote comprado agora */
  newPackLastDay: string;
};

/** O vencimento é exclusivo (0h do dia seguinte): o último dia que vale é o do instante anterior. */
const lastDay = (validUntil: Date) => todayStr(new Date(validUntil.getTime() - 1));

/** null quando o salão não envia pelo saldo da Bubbly, ou está só para consulta ou encerrado. */
export async function loadUsageView(
  tenantId: string,
  who: { paysPlan: boolean; native: boolean },
  now = new Date(),
): Promise<UsageView | null> {
  const [t] = await getDb().select({ provider: tenants.whatsappProvider }).from(tenants).where(eq(tenants.id, tenantId));
  if (!t || !paidByBubbly(t.provider as WaTenant["provider"])) return null;

  const { allowance, balance } = await loadWaBalance(tenantId, now);
  const reason = allowance.ok ? null : allowance.reason;
  if (reason === "read_only" || reason === "closed") return null;

  return {
    level: waLevel(balance),
    used: balance.used,
    limit: balance.limit,
    packLimit: balance.packLimit,
    packCount: balance.packCount,
    packLastDay: balance.packUntil && lastDay(balance.packUntil),
    month: waMonth(now),
    paused: reason,
    canBuy: who.paysPlan && !who.native && allowance.ok && (await billingEnabledFor(tenantId)),
    newPackLastDay: lastDay(packValidUntil(now)),
  };
}
