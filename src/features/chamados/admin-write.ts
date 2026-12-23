// Escritas do dono nos chamados, como dono do banco. Sem checagem de admin aqui: quem chama (admin-actions.ts)
// já passou pelo requireAdmin. Separado para os testes de banco chamarem direto.
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { nextStatus, type TicketStatus } from "./rules";

export type TeamKind = "reply" | "ask" | "resolve";

/**
 * Envio da equipe: grava a mensagem e muda a situação. `null` = chamado não existe ou a situação não aceita
 * (resolvido). Tudo na mesma transação: não peça outra conexão aqui dentro.
 */
export async function teamWrite(
  number: number,
  kind: TeamKind,
  userId: string,
  body: string,
  now: Date,
): Promise<{ tenantId: string | null; openedBy: string | null } | null> {
  return getDb().transaction(async (tx) => {
    // Linha travada: se o cliente responder ao mesmo tempo, um espera o outro e a situação segue a tabela
    const [t] = await tx.execute<{
      id: string;
      tenant_id: string | null;
      opened_by: string | null;
      phone: string | null;
      status: TicketStatus;
    }>(sql`select id, tenant_id, opened_by, phone, status from support_tickets where number = ${number} for update`);
    if (!t) return null;
    const next = nextStatus(t.status, `team_${kind}`);
    if (!next) return null;

    const at = sql`${now.toISOString()}::timestamptz`;
    await tx.execute(sql`
      insert into support_ticket_messages (ticket_id, tenant_id, author, user_id, body, wa_kind, wa_status)
      values (${t.id}, ${t.tenant_id}, 'team', ${userId}, ${body}, ${kind}, ${t.phone ? "pending" : "none"})`);
    await tx.execute(sql`
      update support_tickets set
        -- Perguntar de novo reinicia o prazo do encerramento automático
        status_changed_at = case when status = ${next} and ${next} <> 'waiting' then status_changed_at else ${at} end,
        status = ${next},
        waiting_since = null,
        resolved_at = ${next === "resolved" ? at : sql`null`},
        confirmed_at = null
      where id = ${t.id}`);
    return { tenantId: t.tenant_id, openedBy: t.opened_by };
  });
}

/** "Enviar de novo": só o que falhou volta para a fila, com as tentativas zeradas e as 24 h contando de agora. */
export async function teamRetry(messageId: string, now: Date): Promise<{ tenantId: string | null } | null> {
  const [m] = await getDb().execute<{ tenant_id: string | null }>(sql`
    update support_ticket_messages set wa_status = 'pending', wa_attempts = 0, wa_claimed_at = ${now.toISOString()}::timestamptz
    where id = ${messageId} and wa_status = 'failed'
    returning tenant_id`);
  return m ? { tenantId: m.tenant_id } : null;
}

/**
 * Logins que recebem o push de um chamado: os donos do salão e quem abriu (o chamado pode falar de dinheiro).
 * `memberships` só o dono do banco lê: chame ANTES do `withTenant`.
 */
export async function pushTargets(tenantId: string, openedBy: string | null): Promise<Set<string>> {
  const owners = await getDb().execute<{ user_id: string }>(
    sql`select user_id from memberships where tenant_id = ${tenantId} and role = 'owner'`,
  );
  const targets = new Set(owners.map((o) => o.user_id));
  if (openedBy) targets.add(openedBy);
  return targets;
}
