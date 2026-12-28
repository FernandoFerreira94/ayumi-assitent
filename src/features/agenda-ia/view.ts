import "server-only";
import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { aiConversations, aiRuns } from "@/db/schema";
import { usageState, type UsageState } from "@/features/billing/entitlements";
import { AUTO_AGENDA_AVAILABLE } from "@/features/billing/plans";
import { isWhatsAppConnected, loadWaTenant } from "@/features/messaging/provider";
import { addDays, formatDayMonth, formatTime } from "@/lib/dates";
import { phoneLabel } from "@/lib/phone";
import { agentAccess, type AgentAccess } from "./access";
import { loadAgentConfig, type AgentConfig } from "./config";
import { AGENT_LIMITS, billingMonth } from "./limits";
import { platformAgentOn } from "./platform";
import { conversationsUsed } from "./usage";

export type GuestWaiting = { id: string; phone: string; waUrl: string; when: string };

export type AgentView = {
  access: AgentAccess;
  onSale: boolean;
  whatsappOn: boolean;
  /** Chave geral da Bubbly: desligada, os ajustes ficam salvos mas a IA não responde. */
  platformOn: boolean;
  config: AgentConfig;
  /** Já testou a IA pelo app: ligar pela primeira vez não pergunta de novo */
  tested: boolean;
  /** Quem não é cliente e espera uma pessoa responder */
  guests: GuestWaiting[];
  usage: { used: number; limit: number; state: UsageState; resetsOn: string };
};

/** Passados pela IA e ainda sem resposta da pessoa depois da última mensagem. */
async function listGuestsWaiting(tx: Tx, now: Date): Promise<GuestWaiting[]> {
  const rows = await tx
    .select({ id: aiConversations.id, phone: aiConversations.phone, at: aiConversations.lastInAt })
    .from(aiConversations)
    .where(
      and(
        isNull(aiConversations.clientId),
        eq(aiConversations.state, "human"),
        gt(aiConversations.lastInAt, new Date(now.getTime() - 30 * 86_400_000)),
        or(isNull(aiConversations.ownerWroteAt), gt(aiConversations.lastInAt, aiConversations.ownerWroteAt)),
      ),
    )
    .orderBy(desc(aiConversations.lastInAt))
    .limit(20);
  return rows.map((r) => ({
    id: r.id,
    phone: phoneLabel(r.phone),
    waUrl: `https://wa.me/${r.phone.replace(/\D/g, "")}`,
    when: `${formatDayMonth(r.at!)} às ${formatTime(r.at!)}`,
  }));
}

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
      tested: (await tx.select({ id: aiRuns.id }).from(aiRuns).where(eq(aiRuns.isTest, true)).limit(1)).length > 0,
      guests: await listGuestsWaiting(tx, now),
    })),
  ]);
  const limit = AGENT_LIMITS.conversationsPerMonth;
  return {
    access,
    onSale: AUTO_AGENDA_AVAILABLE,
    whatsappOn: !!wa && isWhatsAppConnected(wa),
    platformOn,
    config: data.config,
    tested: data.tested,
    guests: data.config.guestsOn ? data.guests : [],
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
