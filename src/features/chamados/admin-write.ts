// Escritas do dono nos chamados, como dono do banco. Sem checagem de admin aqui: quem chama (admin-actions.ts)
// já passou pelo requireAdmin. Separado para os testes de banco chamarem direto.
import { sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { nextStatus, type TicketStatus } from "./rules";

export type TeamKind = "reply" | "ask" | "resolve" | "check";
/** O que a tela do Admin envia à mão; `check` só sai da aprovação de uma sugestão. */
export type ManualKind = Exclude<TeamKind, "check">;

/**
 * O cliente escreveu depois do que a investigação leu (`r` = support_ticket_runs). Comparado no banco: um Date
 * perderia os microssegundos.
 */
export const customerWroteAfter = sql`exists (select 1 from support_ticket_messages m
  where m.ticket_id = r.ticket_id and m.author = 'customer' and m.created_at > r.seen_until)`;

/**
 * Quem respondeu por fora dispensou a sugestão que esperava; `userId` nulo = o dono pelo celular. Chame com o
 * chamado já travado (ordem: chamado, depois a investigação).
 */
export async function dismissSuggestion(tx: Tx, number: number, userId: string | null, now: Date): Promise<void> {
  await tx.execute(sql`
    update support_ticket_runs r set
      decision = case when ${customerWroteAfter} then 'superseded' else 'manual' end,
      decided_by = ${userId}, decided_at = ${now.toISOString()}::timestamptz
    from support_tickets t
    where t.id = r.ticket_id and t.number = ${number} and r.decision = 'waiting'`);
}

/**
 * Envio da equipe: grava a mensagem e muda a situação. `null` = chamado não existe ou a situação não aceita
 * (resolvido). Tudo na transação de quem chama: não peça outra conexão aqui dentro.
 */
export async function teamWriteTx(
  tx: Tx,
  number: number,
  kind: TeamKind,
  userId: string,
  body: string,
  now: Date,
): Promise<{ tenantId: string | null; openedBy: string | null } | null> {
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
}

export async function teamWrite(
  number: number,
  kind: TeamKind,
  userId: string,
  body: string,
  now: Date,
): Promise<{ tenantId: string | null; openedBy: string | null } | null> {
  return getDb().transaction(async (tx) => {
    const done = await teamWriteTx(tx, number, kind, userId, body, now);
    if (done) await dismissSuggestion(tx, number, userId, now);
    return done;
  });
}

/**
 * "Enviar de novo": só o que falhou volta para a fila, com as tentativas zeradas e as 24 h contando de agora.
 * `not_waiting`: era uma pergunta (ou o lembrete dela) e o chamado já não espera resposta.
 */
export async function teamRetry(messageId: string, now: Date): Promise<{ tenantId: string | null } | "not_waiting" | null> {
  const [m] = await getDb().execute<{ tenant_id: string | null }>(sql`
    update support_ticket_messages m set wa_status = 'pending', wa_attempts = 0, wa_claimed_at = ${now.toISOString()}::timestamptz
    from support_tickets t
    where t.id = m.ticket_id and m.id = ${messageId} and m.wa_status = 'failed'
      and (m.wa_kind is null or m.wa_kind not in ('ask', 'check', 'nudge') or t.status = 'waiting')
    returning m.tenant_id`);
  if (m) return { tenantId: m.tenant_id };
  const [failed] = await getDb().execute(
    sql`select 1 from support_ticket_messages where id = ${messageId} and wa_status = 'failed'`,
  );
  return failed ? "not_waiting" : null;
}

/**
 * Logins que recebem o push de um chamado: os donos do salão e quem abriu (o chamado pode falar de dinheiro).
 * `awaits` (a equipe espera resposta): só quem abriu ou, sem autor, os donos, como o alerta do Painel.
 * `memberships` só o dono do banco lê: chame ANTES do `withTenant`.
 */
export async function pushTargets(tenantId: string, openedBy: string | null, awaits: boolean): Promise<Set<string>> {
  if (awaits && openedBy) return new Set([openedBy]);
  const owners = await getDb().execute<{ user_id: string }>(
    sql`select user_id from memberships where tenant_id = ${tenantId} and role = 'owner'`,
  );
  const targets = new Set(owners.map((o) => o.user_id));
  if (openedBy) targets.add(openedBy);
  return targets;
}
