// Lembrete de quem responde no sistema e não respondeu em 24 h (worker). Roda como dono do banco.
import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { inAppSql } from "./access";
import { NUDGE_HOURS } from "./rules";
import { NUDGE_BODY } from "./texts";

/**
 * Grava um lembrete por pergunta (desde `status_changed_at`) nos chamados em "Esperando você". O aviso no WhatsApp
 * sai pela fila. Devolve quem precisa do push.
 */
export async function nudgeTickets(now: Date): Promise<{ number: number; tenantId: string; openedBy: string | null }[]> {
  const before = new Date(now.getTime() - NUDGE_HOURS * 3_600_000).toISOString();
  return getDb().transaction(async (tx) => {
    // Dois workers no ar não lembram duas vezes; a trava solta junto com a transação
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('support-nudge'))`);
    const due = await tx.execute<{
      id: string;
      number: string | number;
      tenant_id: string;
      opened_by: string | null;
      phone: string | null;
    }>(sql`
      select t.id, t.number, t.tenant_id, t.opened_by, t.phone from support_tickets t
      where t.status = 'waiting' and t.status_changed_at < ${before}::timestamptz and t.tenant_id is not null
        and ${inAppSql("t")}
        and not exists (select 1 from support_ticket_messages n
          where n.ticket_id = t.id and n.wa_kind = 'nudge' and n.created_at >= t.status_changed_at)
      for update of t skip locked`);
    for (const t of due) {
      await tx.execute(sql`
        insert into support_ticket_messages (ticket_id, tenant_id, author, body, wa_kind, wa_status, created_at)
        values (${t.id}, ${t.tenant_id}, 'system', ${NUDGE_BODY}, 'nudge', ${t.phone ? "pending" : "none"},
          ${now.toISOString()}::timestamptz)`);
    }
    return due.map((t) => ({ number: Number(t.number), tenantId: t.tenant_id, openedBy: t.opened_by }));
  });
}
