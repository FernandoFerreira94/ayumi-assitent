import "server-only";
import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { getDb } from "@/db/client";
import { errCode, log } from "@/lib/log";

export type AdminAction =
  | "view_overview"
  | "view_subscribers"
  | "view_subscriber"
  | "view_payments"
  | "export_payments"
  | "view_security"
  | "view_usage"
  | "view_support"
  | "support_reply"
  | "ticket_reply"
  | "ticket_ask"
  | "ticket_resolve"
  | "ticket_retry"
  | "ticket_agent_approve"
  | "ticket_agent_edit"
  | "ticket_agent_reject"
  | "ticket_agent_on"
  | "ticket_agent_off"
  | "view_notices"
  | "view_unclear"
  | "view_month_phrases"
  | "month_phrases_approved"
  | "month_phrases_edited"
  | "month_phrases_regenerated"
  | "unclear_labeled"
  | "view_feedback"
  | "notice_created"
  | "notice_ended"
  | "sessions_revoked"
  | "courtesy_granted"
  | "test_plan_set"
  | "agent_addon_on"
  | "agent_addon_off"
  | "agent_platform_on"
  | "agent_platform_off"
  | "account_plan_set"
  | "support_phone_changed"
  | "support_wa_pair"
  | "support_wa_disconnect"
  | "support_agent_on"
  | "support_agent_off"
  | "support_human_release"
  | "owner_phone_changed"
  | "owner_commands_off"
  | "owner_wa_done"
  | "lead_deleted"
  | "view_receiver"
  | "billing_receiver_connected"
  | "billing_receiver_changed"
  | "step_up_ok"
  | "step_up_failed"
  | "2fa_enabled"
  | "backup_codes_regenerated";

export const ADMIN_ACTION_LABEL: Record<AdminAction, string> = {
  view_overview: "Abriu a visão geral",
  view_subscribers: "Abriu assinantes",
  view_subscriber: "Abriu um estabelecimento",
  view_payments: "Abriu pagamentos",
  export_payments: "Exportou pagamentos",
  view_security: "Abriu segurança",
  view_usage: "Abriu uso",
  view_support: "Abriu o suporte",
  support_reply: "Respondeu no suporte",
  ticket_reply: "Respondeu um chamado",
  ticket_ask: "Pediu informação num chamado",
  ticket_resolve: "Resolveu um chamado",
  ticket_retry: "Reenviou um aviso de chamado",
  ticket_agent_approve: "Aprovou a sugestão de um chamado",
  ticket_agent_edit: "Editou e enviou a sugestão de um chamado",
  ticket_agent_reject: "Descartou a sugestão de um chamado",
  ticket_agent_on: "Ligou o agente dos chamados",
  ticket_agent_off: "Desligou o agente dos chamados",
  view_notices: "Abriu avisos",
  view_unclear: "Abriu respostas não entendidas",
  unclear_labeled: "Rotulou respostas não entendidas",
  view_month_phrases: "Abriu as frases do mês",
  month_phrases_approved: "Aprovou as frases do mês",
  month_phrases_edited: "Editou uma frase do mês",
  month_phrases_regenerated: "Gerou as frases do mês",
  view_feedback: "Abriu o feedback do lançamento",
  notice_created: "Publicou um aviso",
  notice_ended: "Encerrou um aviso",
  sessions_revoked: "Encerrou outras sessões",
  courtesy_granted: "Concedeu cortesia",
  test_plan_set: "Mudou o plano de teste de uma conta",
  agent_addon_on: "Liberou a Agenda automática de uma conta",
  agent_addon_off: "Desligou a Agenda automática de uma conta",
  agent_platform_on: "Ligou a Agenda automática em geral",
  agent_platform_off: "Desligou a Agenda automática em geral",
  account_plan_set: "Mudou o plano de uma conta",
  support_phone_changed: "Trocou o WhatsApp do suporte",
  support_wa_pair: "Gerou código para conectar o WhatsApp do suporte",
  support_wa_disconnect: "Desconectou o WhatsApp do suporte",
  support_agent_on: "Ligou a IA de suporte",
  support_agent_off: "Desligou a IA de suporte",
  support_human_release: "Devolveu uma conversa para a Bubbly",
  owner_phone_changed: "Trocou o número que dá comandos",
  owner_commands_off: "Desligou os comandos pelo WhatsApp",
  owner_wa_done: "Fez um pedido do dono pelo WhatsApp",
  lead_deleted: "Excluiu um contato salvo",
  view_receiver: "Abriu o recebimento das assinaturas",
  billing_receiver_connected: "Conectou a conta que recebe as assinaturas",
  billing_receiver_changed: "Trocou a conta que recebe as assinaturas",
  step_up_ok: "Código confirmado",
  step_up_failed: "Código errado",
  "2fa_enabled": "Ativou o 2FA",
  backup_codes_regenerated: "Gerou novos códigos de recuperação",
};

async function clientIp(): Promise<string | null> {
  try {
    const h = await headers();
    return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
  } catch {
    return null;
  }
}

/** Grava quem abriu o quê no painel. Nunca lança: falha de registro não pode derrubar a tela. */
export async function logAdminAccess(input: { userId: string; action: AdminAction; target?: string }): Promise<void> {
  try {
    const ip = await clientIp();
    const target = input.target ?? null;
    // Abrir a mesma tela de novo em 2 min (voltar, fechar o detalhe, recarregar) não vira linha nova:
    // o registro fica legível. Ações (código, 2FA, exportar, encerrar sessões) sempre gravam.
    if (input.action.startsWith("view_")) {
      await getDb().execute(
        sql`insert into admin_audit_log (user_id, action, target, ip)
            select ${input.userId}, ${input.action}, ${target}, ${ip}
            where not exists (
              select 1 from admin_audit_log
              where user_id = ${input.userId} and action = ${input.action}
                and target is not distinct from ${target} and created_at > now() - interval '2 minutes'
            )`,
      );
    } else {
      await getDb().execute(
        sql`insert into admin_audit_log (user_id, action, target, ip)
            values (${input.userId}, ${input.action}, ${target}, ${ip})`,
      );
    }
  } catch (e) {
    log("warn", "admin_audit_failed", { action: input.action, ...errCode(e) });
  }
}

export type AdminAccessRow = { action: AdminAction; target: string | null; ip: string | null; createdAt: Date };

/** Últimos acessos ao painel (tela Segurança). Chame só depois do requireAdmin. */
export async function recentAdminAccess(limit = 50): Promise<AdminAccessRow[]> {
  const rows = await getDb().execute<{
    action: AdminAction;
    target: string | null;
    ip: string | null;
    created_at: string | Date;
  }>(sql`select action, target, ip, created_at from admin_audit_log order by created_at desc limit ${limit}`);
  return rows.map((r) => ({ action: r.action, target: r.target, ip: r.ip, createdAt: new Date(r.created_at) }));
}
