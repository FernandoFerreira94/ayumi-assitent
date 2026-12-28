import "server-only";
// Chave geral da Agenda automática e o gasto do mês: linha única, só o servidor como dono do banco lê e escreve.
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { dayRange } from "@/lib/dates";
import { errCode, log } from "@/lib/log";
import { billingMonth } from "./limits";

/** Nunca lança: erro de leitura (ou tabela ainda não criada) conta como desligada. */
export async function platformAgentOn(): Promise<boolean> {
  try {
    const rows = await getDb().execute<{ enabled: boolean }>(sql`select enabled from platform_ai_agent`);
    return Array.from(rows)[0]?.enabled === true;
  } catch (e) {
    log("warn", "agenda_ai_platform_read_failed", errCode(e));
    return false;
  }
}

export async function setPlatformAgent(on: boolean, userId: string): Promise<void> {
  await getDb().execute(sql`
    insert into platform_ai_agent (enabled, updated_by) values (${on}, ${userId})
    on conflict (id) do update set enabled = excluded.enabled, updated_by = excluded.updated_by, updated_at = now()`);
}

export async function monthCostMicros(now = new Date()): Promise<number> {
  const rows = await getDb().execute<{ total: string }>(
    sql`select coalesce(sum(cost_micros), 0) as total from ai_runs where created_at >= ${dayRange(billingMonth(now))[0].toISOString()}::timestamptz`,
  );
  return Number(Array.from(rows)[0]?.total ?? 0);
}
