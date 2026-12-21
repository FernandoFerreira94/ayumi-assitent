import "server-only";
import { sql } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { loadPlanView } from "@/features/billing/view";
import { whatsappState } from "@/features/shell/status";
import { errCode, log } from "@/lib/log";
import { accountToolText, type AccountRunner, type AccountToolName, type FailedMessages } from "./account-rules";

/**
 * Consultas só de leitura que a Bolha pode fazer na conta ligada ao telefone (vínculo por código do app).
 * Cada uma devolve um resumo curto em texto, sem nome nem telefone de cliente. O estabelecimento vem do vínculo,
 * nunca do modelo: o modelo só escolhe qual consulta, sem parâmetro nenhum.
 */
export function accountRunner(tenantId: string, now: () => Date = () => new Date()): AccountRunner {
  return async (name: AccountToolName) => {
    try {
      switch (name) {
        case "estado_whatsapp":
          return accountToolText({ name, state: await whatsappState(tenantId) }, now());
        case "plano_e_teste":
          return accountToolText({ name, plan: await loadPlanView(tenantId, "") }, now());
        case "mensagens_com_falha":
          return accountToolText({ name, failed: await failedMessages(tenantId, now()) }, now());
      }
    } catch (e) {
      log("warn", "bolha_account_tool_failed", { tool: name, ...errCode(e) });
      return "Não consegui consultar agora. Diga que vai chamar uma pessoa da equipe.";
    }
  };
}

/** Mensagens que o estabelecimento mandou nos últimos 7 dias e quantas falharam (RLS: só a própria conta). */
async function failedMessages(tenantId: string, now: Date): Promise<FailedMessages> {
  const since = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx.execute<{ sent: number; failed: number; last_failed: Date | null }>(sql`
      select count(*)::int as sent,
             count(*) filter (where delivery = 'failed')::int as failed,
             max(created_at) filter (where delivery = 'failed') as last_failed
      from messages where direction = 'out' and created_at > ${since}`);
    return { sent: r?.sent ?? 0, failed: r?.failed ?? 0, lastFailedAt: r?.last_failed ? new Date(r.last_failed) : null };
  });
}
