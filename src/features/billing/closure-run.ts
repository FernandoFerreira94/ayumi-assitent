import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { tenants } from "@/db/schema";
import { sendEmail } from "@/lib/email";
import { errCode, log } from "@/lib/log";
import { closureDates } from "./closure";
import { isCourtesyEmail } from "./flags";

export type ClosureDeps = {
  sendEmail: typeof sendEmail;
  /** Task 18: apaga os dados de operação do estabelecimento. */
  purge: (tenantId: string) => Promise<void>;
};

export type ClosureRun = {
  enteredReadOnly: number;
  warned: number;
  purged: number;
  failed: number;
};

type Candidate = { id: string; name: string; timezone: string; period_end: Date; emails: string[] };

/**
 * Estabelecimentos cujo período pago acabou sem renovação: última assinatura cancelada com período vencido,
 * sem assinatura vigente (active/past_due), sem cortesia em curso e ainda fora do "só consulta".
 */
async function findCandidates(now: Date): Promise<Candidate[]> {
  const rows = await getDb().execute<Candidate>(sql`
    select t.id, t.name, t.timezone,
      (select max(s.current_period_end) from billing_subscriptions s
        where s.tenant_id = t.id and s.status = 'canceled') as period_end,
      coalesce((select array_agg(u.email) from memberships m join "user" u on u.id = m.user_id
        where m.tenant_id = t.id), '{}') as emails
    from tenants t
    where t.read_only_since is null and t.closed_at is null
      and exists (select 1 from billing_subscriptions s
        where s.tenant_id = t.id and s.status = 'canceled' and s.current_period_end <= ${now.toISOString()}::timestamptz)
      and not exists (select 1 from billing_subscriptions s
        where s.tenant_id = t.id and s.status in ('active', 'past_due'))
      and not exists (select 1 from billing_courtesy_grants g
        where g.tenant_id = t.id and g.ends_at > ${now.toISOString()}::timestamptz)`);
  return Array.from(rows).map((r) => ({ ...r, period_end: new Date(r.period_end) }));
}

/**
 * De hora em hora: põe em "só consulta" quem cancelou e já passou do fim do período pago. Nenhuma mensagem sai
 * para os clientes finais (decisão 07/12: só o dono é avisado). A transição é uma atualização condicional
 * (`read_only_since` nulo → preenchido), então reexecutar o job não repete nada. Erro de um estabelecimento
 * não para os outros. Os passos `warned` e `purged` são da Task 18.
 */
export async function runAccountClosure(deps: ClosureDeps, now = new Date()): Promise<ClosureRun> {
  const db = getDb();
  const out: ClosureRun = { enteredReadOnly: 0, warned: 0, purged: 0, failed: 0 };

  for (const c of await findCandidates(now)) {
    try {
      if (c.emails.some((e) => isCourtesyEmail(e))) continue; // cortesia por e-mail nunca entra no pós-cancelamento
      const { readOnlyFrom, purgeAt } = closureDates(c.period_end);
      const moved = await db
        .update(tenants)
        .set({ readOnlySince: readOnlyFrom, purgeAt })
        .where(and(eq(tenants.id, c.id), isNull(tenants.readOnlySince), isNull(tenants.closedAt)))
        .returning({ id: tenants.id });
      if (!moved.length) continue; // outra rodada já moveu
      out.enteredReadOnly++;
    } catch (e) {
      out.failed++;
      log("warn", "closure_tenant_failed", { tenant: c.id, ...errCode(e) });
    }
  }

  // Task 18: aviso de 7 dias (`warned`) e limpeza depois dos 90 dias (`purged`) entram aqui.
  return out;
}

/** Dependências reais do worker. `purge` ainda não existe (Task 18) e nenhum passo atual o chama. */
export function realClosureDeps(): ClosureDeps {
  return {
    sendEmail,
    purge: async () => {
      throw new Error("purge ainda não implementado (Task 18)");
    },
  };
}
