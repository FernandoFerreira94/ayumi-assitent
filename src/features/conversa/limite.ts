import "server-only";
import { and, count, eq, gte } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { aiRuns } from "@/db/schema";
import { overBudget } from "@/features/agenda-ia/usage";
import { dayRange, todayStr } from "@/lib/dates";
import { CONVERSA_VERSAO, type Uso } from "./haiku";

export const LEITURAS_POR_DIA = 200;
export const POR_MINUTO = 10;

/** Ainda cabe uma leitura por IA hoje? Limite da conta e o teto de gasto que já existe. */
export async function podeLer(tenantId: string, now: Date): Promise<boolean> {
  const [r] = await withTenant(tenantId, (tx) =>
    tx
      .select({ n: count() })
      .from(aiRuns)
      .where(and(eq(aiRuns.promptVersion, CONVERSA_VERSAO), gte(aiRuns.createdAt, dayRange(todayStr(now))[0]))),
  );
  return (r?.n ?? 0) < LEITURAS_POR_DIA && !(await overBudget(tenantId, now));
}

const vistos = new Map<string, number[]>();
/** Até 10 mensagens por minuto por pessoa. Em memória: o objetivo é segurar o dedo preso, não contar com exatidão. */
export function ritmo(userId: string, agora: number): boolean {
  const ultimos = (vistos.get(userId) ?? []).filter((t) => agora - t < 60_000);
  const ok = ultimos.length < POR_MINUTO;
  if (ok) ultimos.push(agora);
  vistos.set(userId, ultimos);
  if (vistos.size > 500) for (const [k, v] of vistos) if (agora - (v.at(-1) ?? 0) > 60_000) vistos.delete(k);
  return ok;
}

/** O gasto, sem o texto da conversa. */
export async function registrar(tenantId: string, intencao: string, u: Uso): Promise<void> {
  await withTenant(tenantId, (tx) =>
    tx.insert(aiRuns).values({
      tenantId,
      output: intencao,
      inputTokens: u.tokensIn,
      outputTokens: u.tokensOut,
      cacheReadTokens: u.cacheRead,
      costMicros: u.costMicros,
      latencyMs: u.ms,
      model: u.model,
      promptVersion: CONVERSA_VERSAO,
    }),
  );
}
