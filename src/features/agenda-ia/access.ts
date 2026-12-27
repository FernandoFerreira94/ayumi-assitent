import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { aiAgentConfig, tenants } from "@/db/schema";
import { errCode, log } from "@/lib/log";
import { platformAgentOn } from "./platform";

/** none: Empresa, só consulta ou encerrada. locked: sem o pacote. ready: pode ligar. */
export type AgentAccess = "none" | "locked" | "ready";

export async function agentAccess(tenantId: string, now = new Date()): Promise<AgentAccess> {
  const [t] = await getDb()
    .select({
      plan: tenants.plan,
      readOnlySince: tenants.readOnlySince,
      closedAt: tenants.closedAt,
      addon: tenants.addonAgendaAutomatica,
      addonUntil: tenants.addonAgendaAte,
      // Assinatura viva com o adicional (cancelada vale até o fim do período pago)
      subscribed: sql<boolean>`exists (select 1 from billing_subscriptions s where s.tenant_id = tenants.id and s.auto_agenda
        and (s.status in ('active', 'past_due') or (s.status = 'canceled' and s.current_period_end > ${now.toISOString()}::timestamptz)))`,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  if (!t || t.plan !== "individual" || t.readOnlySince || t.closedAt) return "none";
  const granted = t.addon && (!t.addonUntil || t.addonUntil > now);
  return granted || t.subscribed ? "ready" : "locked";
}

/** A IA pode agir nesta conta agora? Qualquer erro de leitura conta como desligada. */
export async function agentRuns(tenantId: string, now = new Date()): Promise<boolean> {
  try {
    if (!(await platformAgentOn()) || (await agentAccess(tenantId, now)) !== "ready") return false;
    const [config] = await withTenant(tenantId, (tx) =>
      tx.select({ enabled: aiAgentConfig.enabled }).from(aiAgentConfig).where(eq(aiAgentConfig.tenantId, tenantId)),
    );
    return config?.enabled === true;
  } catch (e) {
    log("warn", "agenda_ai_access_failed", errCode(e));
    return false;
  }
}
