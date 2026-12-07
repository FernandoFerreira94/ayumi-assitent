import { eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { tenants } from "@/db/schema";
import { parseMoney } from "@/lib/money";

/** Menos que isso e o ticket do mês ainda não é confiável: usa a média dos últimos 90 dias. */
const MIN_VISITS_FOR_TICKET = 5;
/** Igual ao CHECK da 0115 (a máscara de reais já trava em R$ 99.999,99). */
const MAX_GOAL_CENTS = 100_000_000;

export type GoalProgress = { pct: number; missingCents: number; visitsLeft: number | null; reached: boolean };

/** Quanto falta para a meta do mês e quantos atendimentos isso representa (null quando não dá para estimar). */
export function goalProgress(i: {
  goalCents: number;
  earnedCents: number;
  doneCount: number;
  fallbackTicketCents: number;
}): GoalProgress {
  const reached = i.earnedCents >= i.goalCents;
  const missingCents = Math.max(0, i.goalCents - i.earnedCents);
  // 100% só quando bateu; 99,6% não pode aparecer como "100%" com falta de dinheiro
  const raw = Math.round((Math.max(0, i.earnedCents) / i.goalCents) * 100);
  const pct = reached ? 100 : Math.min(raw, 99);
  const ticket = i.doneCount >= MIN_VISITS_FOR_TICKET ? i.earnedCents / i.doneCount : i.fallbackTicketCents;
  const visitsLeft = reached || !(ticket > 0) ? null : Math.ceil(missingCents / ticket);
  return { pct, missingCents, visitsLeft, reached };
}

/** Campo "goal" em reais: vazio = remover (undefined), inválido = null, senão centavos (> 0 e < R$ 1.000.000). */
export function parseGoal(raw: string): number | null | undefined {
  if (!raw.trim()) return undefined;
  const cents = parseMoney(raw);
  return cents !== null && cents > 0 && cents < MAX_GOAL_CENTS ? cents : null;
}

/** Meta do mês do estabelecimento (null = sem meta). */
export async function getMonthlyGoal(tx: Tx): Promise<number | null> {
  const [t] = await tx.select({ goal: tenants.monthlyGoalCents }).from(tenants);
  return t?.goal ?? null;
}

export async function setMonthlyGoal(tx: Tx, tenantId: string, cents: number | null): Promise<void> {
  await tx.update(tenants).set({ monthlyGoalCents: cents }).where(eq(tenants.id, tenantId));
}
