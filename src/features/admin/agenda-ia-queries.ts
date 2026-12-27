import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { requireAdmin } from "./guard";

export type AgentAccount = { tenantId: string; name: string; ownerEmail: string; on: boolean; until: string | null };

/** Contas do plano Individual, com as liberadas primeiro. */
export async function getAgentAccounts(): Promise<AgentAccount[]> {
  await requireAdmin();
  const rows = await getDb().execute<{ tenantId: string; name: string; ownerEmail: string; on: boolean; until: Date | string | null }>(sql`
    select t.id as "tenantId", t.name, coalesce(o.email, '') as "ownerEmail",
      t.addon_agenda_automatica as "on", t.addon_agenda_ate as "until"
    from tenants t
    left join lateral (
      select u.email from memberships m join "user" u on u.id = m.user_id
      where m.tenant_id = t.id and m.role = 'owner' order by u.email limit 1
    ) o on true
    where t.plan = 'individual'
    order by t.addon_agenda_automatica desc, lower(t.name)`);
  return Array.from(rows, (r) => ({ ...r, until: r.until ? new Date(r.until).toISOString() : null }));
}
