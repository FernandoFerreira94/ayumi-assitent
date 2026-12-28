import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { aiAgentConfig, aiAgentLevels, professionals, tenants } from "@/db/schema";
import { DEFAULT_LEVELS, type AgentPatch, type Levels } from "./config-rules";
import { DEFAULT_VOICE, type Voice } from "./voice";

export type AgentConfig = { enabled: boolean; guestsOn: boolean; levels: Levels; rules: string; rulesOn: boolean } & Voice;

/** No Individual só há uma profissional ativa: a mais antiga. */
async function mainProfessional(tx: Tx): Promise<string | null> {
  const [p] = await tx
    .select({ id: professionals.id })
    .from(professionals)
    .where(eq(professionals.active, true))
    .orderBy(asc(professionals.createdAt))
    .limit(1);
  return p?.id ?? null;
}

/** Antes da primeira gravação, "Espera meu ok" do link faz Agendar nascer em "Pede ok". */
export async function loadAgentConfig(tx: Tx, tenantId: string): Promise<AgentConfig> {
  const [tenant] = await getDb()
    .select({ needsOk: tenants.publicNeedsOk, rules: tenants.aiRules })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const [config] = await tx.select().from(aiAgentConfig).where(eq(aiAgentConfig.tenantId, tenantId));
  const professionalId = await mainProfessional(tx);
  const [levels] = professionalId
    ? await tx.select().from(aiAgentLevels).where(eq(aiAgentLevels.professionalId, professionalId))
    : [];
  return {
    enabled: config?.enabled ?? false,
    guestsOn: config?.guestsOn ?? false,
    levels: levels
      ? { book: levels.book, reschedule: levels.reschedule, cancel: levels.cancel }
      : { ...DEFAULT_LEVELS, book: tenant?.needsOk ? "ask" : "auto" },
    rules: tenant?.rules ?? "",
    rulesOn: config?.rulesOn ?? true,
    tone: config?.tone ?? DEFAULT_VOICE.tone,
    emoji: config?.emoji ?? DEFAULT_VOICE.emoji,
  };
}

/** Grava só o que veio. A primeira gravação fixa os níveis de partida, para uma mudança no link não mexer neles. */
export async function saveAgentConfig(tx: Tx, tenantId: string, userId: string, patch: AgentPatch): Promise<void> {
  const current = await loadAgentConfig(tx, tenantId);
  const now = new Date();
  const next = {
    enabled: patch.enabled ?? current.enabled,
    guestsOn: patch.guestsOn ?? current.guestsOn,
    rulesOn: patch.rulesOn ?? current.rulesOn,
    tone: patch.tone ?? current.tone,
    emoji: patch.emoji ?? current.emoji,
    updatedBy: userId,
    updatedAt: now,
  };
  await tx
    .insert(aiAgentConfig)
    .values({ tenantId, ...next })
    .onConflictDoUpdate({ target: aiAgentConfig.tenantId, set: next });
  const professionalId = await mainProfessional(tx);
  if (professionalId) {
    const levels = { ...current.levels, ...patch.levels, updatedBy: userId, updatedAt: now };
    await tx
      .insert(aiAgentLevels)
      .values({ tenantId, professionalId, ...levels })
      .onConflictDoUpdate({
        target: [aiAgentLevels.tenantId, aiAgentLevels.professionalId],
        set: patch.levels ? levels : { updatedAt: now },
      });
  }
}

/** O recado usa a coluna que já existe (`tenants.ai_rules`), gravada pelo servidor. */
export async function saveAgentRules(tenantId: string, rules: string): Promise<void> {
  await getDb().update(tenants).set({ aiRules: rules || null }).where(eq(tenants.id, tenantId));
}
