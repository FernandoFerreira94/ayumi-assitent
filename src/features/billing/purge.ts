import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { loadWaTenant, type WaTenant } from "@/features/messaging/provider";

/**
 * Tabelas com `tenant_id` que a limpeza dos 90 dias NÃO apaga: o estabelecimento em si, o que a lei exige guardar
 * (pagamentos e notas `billing_*`) e o vínculo de acesso (o login continua e leva à "Conta encerrada").
 * Tudo mais que tem `tenant_id` é dado de operação e é apagado, inclusive tabela criada no futuro.
 */
export const KEEP_TABLES = [
  "tenants",
  "billing_subscriptions",
  "billing_payments",
  "billing_message_packs",
  "billing_courtesy_grants",
  "billing_events",
  "memberships",
] as const;

export type PurgeDeps = {
  revokeGoogle: (userId: string) => Promise<void>;
  disconnect: (wa: WaTenant) => Promise<void>;
};

/** Tabelas de operação (com `tenant_id`, fora de KEEP_TABLES) na ordem em que podem ser esvaziadas sem violar FK. */
async function purgeOrder(tx: Pick<ReturnType<typeof getDb>, "execute">): Promise<string[]> {
  const keep = sql.join(KEEP_TABLES.map((t) => sql`${t}`), sql`, `);
  const tables = Array.from(
    await tx.execute<{ t: string }>(sql`
      select c.table_name as t from information_schema.columns c
      join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name
      where c.table_schema = 'public' and c.column_name = 'tenant_id' and x.table_type = 'BASE TABLE'
        and c.table_name not in (${keep})`),
  ).map((r) => r.t);
  // Quem aponta (sem cascata) para outra tabela da lista precisa ser esvaziado antes dela
  const edges = Array.from(
    await tx.execute<{ child: string; parent: string }>(sql`
      select cl.relname as child, pl.relname as parent from pg_constraint k
      join pg_class cl on cl.oid = k.conrelid join pg_class pl on pl.oid = k.confrelid
      join pg_namespace n on n.oid = cl.relnamespace
      where k.contype = 'f' and k.confdeltype in ('a', 'r') and k.conrelid <> k.confrelid and n.nspname = 'public'`),
  );
  const left = new Set(tables);
  const ordered: string[] = [];
  while (left.size) {
    const next = [...left].filter((t) => !edges.some((e) => e.parent === t && left.has(e.child)));
    if (!next.length) {
      ordered.push(...left); // ciclo improvável: a transação falha alto em vez de apagar pela metade
      break;
    }
    for (const t of next.sort()) {
      ordered.push(t);
      left.delete(t);
    }
  }
  return ordered;
}

/**
 * Limpeza do pós-cancelamento: apaga os dados de operação do estabelecimento e deixa só o que a lei exige.
 * A linha de `tenants` fica (nome genérico, sem instância do WhatsApp, link do calendário desligado, endereço e
 * contatos zerados, o que também derruba o link do mapa) com `closed_at` = agora. Pagamentos, assinaturas,
 * cortesias e o vínculo do usuário ficam. Só age se o estabelecimento ainda está em "só consulta" e vencido:
 * quem reativou no meio do caminho não é tocado (conferência com a linha travada, na mesma transação).
 * Chamadas fora do banco (Google, WhatsApp) vêm antes, com `.catch`, como em `delete-account.ts`.
 * Roda como dono do banco (o papel do app não apaga tudo isso).
 */
export async function purgeTenantData(tenantId: string, deps: PurgeDeps, now: Date): Promise<void> {
  const db = getDb();
  const nowIso = now.toISOString();
  const due = sql`read_only_since is not null and closed_at is null and not billing_test and purge_at <= ${nowIso}::timestamptz`;
  const [t] = Array.from(
    await db.execute<{ id: string }>(sql`select id from tenants where id = ${tenantId} and ${due}`),
  );
  if (!t) return;
  const members = Array.from(
    await db.execute<{ user_id: string }>(sql`select user_id from memberships where tenant_id = ${tenantId}`),
  );
  for (const m of members) await deps.revokeGoogle(m.user_id).catch(() => undefined);
  const wa = await loadWaTenant(db, tenantId);
  if (wa) await deps.disconnect(wa).catch(() => undefined);

  await db.transaction(async (tx) => {
    const locked = Array.from(
      await tx.execute(sql`select 1 from tenants where id = ${tenantId} and ${due} for update`),
    );
    if (!locked.length) return; // reativou (ou outra rodada limpou) entre a leitura e agora
    // O vínculo fica, mas aponta para `professionals` sem cascata (0073): solta antes de apagar a equipe
    await tx.execute(sql`update memberships set professional_id = null where tenant_id = ${tenantId}`);
    for (const table of await purgeOrder(tx)) {
      await tx.execute(sql`delete from ${sql.identifier(table)} where tenant_id = ${tenantId}`);
    }
    await tx.execute(sql`
      update tenants set
        name = 'Estabelecimento encerrado', whatsapp_instance = null, calendar_token_hash = null,
        icloud_calendar_url = null, address = null, address_cep = null, address_street = null,
        address_number = null, address_complement = null, address_district = null, address_city = null,
        address_state = null, instagram = null, owner_name = null, business_phone = null, pix_key = null,
        city = null, state = null, latitude = null, longitude = null, ai_rules = null, birth_date = null,
        profession = null, segments = '{}', google_synced_at = null, google_event_count = null,
        google_sync_error = null, reminder_template = null, second_reminder_template = null,
        booking_template = null, reschedule_template = null, cancel_template = null,
        reply_confirm_template = null, reply_reschedule_template = null, reply_cancel_template = null,
        deposit_due_template = null, closed_at = ${nowIso}::timestamptz
      where id = ${tenantId}`);
  });
}
