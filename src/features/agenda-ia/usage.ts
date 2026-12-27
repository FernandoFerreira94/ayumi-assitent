import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { aiUsage } from "@/db/schema";
import { dayRange, todayStr } from "@/lib/dates";
import { AGENT_LIMITS, billingMonth } from "./limits";

export async function conversationsUsed(tx: Tx, tenantId: string, now: Date): Promise<number> {
  const [row] = await tx
    .select({ n: aiUsage.conversations })
    .from(aiUsage)
    .where(and(eq(aiUsage.tenantId, tenantId), eq(aiUsage.month, billingMonth(now))));
  return row?.n ?? 0;
}

/**
 * Abre a janela de 24 h da conversa e conta uma conversa do mês. Janela já aberta não conta de novo.
 * Numa transação só: a trava na linha da conversa impede contar duas vezes, e o contador só sobe abaixo do teto.
 */
export async function openWindow(tx: Tx, tenantId: string, conversationId: string, now: Date): Promise<"ok" | "capped"> {
  const rows = await tx.execute<{ open: boolean }>(sql`
    select coalesce(started_at > ${new Date(now.getTime() - AGENT_LIMITS.conversationHours * 3_600_000).toISOString()}::timestamptz, false) as open
    from ai_conversations where id = ${conversationId} and tenant_id = ${tenantId} for update`);
  const conversation = Array.from(rows)[0];
  if (!conversation) return "capped";
  if (conversation.open) return "ok";

  const month = billingMonth(now);
  const counted = await tx.execute(sql`
    insert into ai_usage (tenant_id, month, conversations) values (${tenantId}, ${month}, 1)
    on conflict (tenant_id, month) do update set conversations = ai_usage.conversations + 1
      where ai_usage.conversations < ${AGENT_LIMITS.conversationsPerMonth}
    returning conversations`);
  if (!Array.from(counted).length) return "capped";
  await tx.execute(sql`update ai_conversations set started_at = ${now.toISOString()}::timestamptz, replies = 0
    where id = ${conversationId}`);
  return "ok";
}

/** Gasto do dia da conta e do mês de todas passou do teto? Sem linha de configuração = teto padrão da migration. */
export async function overBudget(tenantId: string, now: Date): Promise<boolean> {
  const day = dayRange(todayStr(now))[0].toISOString();
  const month = dayRange(billingMonth(now))[0].toISOString();
  const rows = await getDb().execute<{ over: boolean }>(sql`
    select
      coalesce((select sum(cost_micros) from ai_runs where tenant_id = ${tenantId} and created_at >= ${day}::timestamptz), 0)
        >= coalesce((select tenant_day_micros from platform_ai_agent), 300000)
      or coalesce((select sum(cost_micros) from ai_runs where created_at >= ${month}::timestamptz), 0)
        >= coalesce((select month_micros from platform_ai_agent), 50000000) as over`);
  return Array.from(rows)[0]?.over === true;
}
