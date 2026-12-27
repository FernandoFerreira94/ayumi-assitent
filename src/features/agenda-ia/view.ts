import "server-only";
import { getDb, withTenant } from "@/db/client";
import { usageState, type UsageState } from "@/features/billing/entitlements";
import { AUTO_AGENDA_AVAILABLE } from "@/features/billing/plans";
import { isWhatsAppConnected, loadWaTenant } from "@/features/messaging/provider";
import { addDays } from "@/lib/dates";
import { agentAccess, type AgentAccess } from "./access";
import { loadAgentConfig, type AgentConfig } from "./config";
import { AGENT_LIMITS, billingMonth } from "./limits";
import { platformAgentOn } from "./platform";
import { conversationsUsed } from "./usage";

export type AgentView = {
  access: AgentAccess;
  onSale: boolean;
  whatsappOn: boolean;
  /** Chave geral da Bubbly: desligada, os ajustes ficam salvos mas a IA não responde. */
  platformOn: boolean;
  config: AgentConfig;
  usage: { used: number; limit: number; state: UsageState; resetsOn: string };
};

/** Nome do mês que vem, para "parou até 1º de janeiro". */
const nextMonthName = (now: Date) =>
  new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(
    new Date(`${addDays(billingMonth(now), 32).slice(0, 7)}-01T12:00:00Z`),
  );

export async function loadAgentView(tenantId: string, now = new Date()): Promise<AgentView> {
  const [access, platformOn, wa, data] = await Promise.all([
    agentAccess(tenantId, now),
    platformAgentOn(),
    loadWaTenant(getDb(), tenantId),
    withTenant(tenantId, async (tx) => ({
      config: await loadAgentConfig(tx, tenantId),
      used: await conversationsUsed(tx, tenantId, now),
    })),
  ]);
  const limit = AGENT_LIMITS.conversationsPerMonth;
  return {
    access,
    onSale: AUTO_AGENDA_AVAILABLE,
    whatsappOn: !!wa && isWhatsAppConnected(wa),
    platformOn,
    config: data.config,
    usage: { used: data.used, limit, state: usageState(data.used, limit), resetsOn: nextMonthName(now) },
  };
}

/** A linha em Ajustes: null = não aparece. */
export async function agentSettingsStatus(tenantId: string, now = new Date()): Promise<string | null> {
  const access = await agentAccess(tenantId, now);
  if (access === "none") return null;
  if (access === "locked") return AUTO_AGENDA_AVAILABLE ? "Conheça" : null;
  const { config, used } = await withTenant(tenantId, async (tx) => ({
    config: await loadAgentConfig(tx, tenantId),
    used: await conversationsUsed(tx, tenantId, now),
  }));
  if (!config.enabled) return "Desligada";
  return used >= AGENT_LIMITS.conversationsPerMonth ? `Parada até 1º de ${nextMonthName(now)}` : "Ligada";
}
