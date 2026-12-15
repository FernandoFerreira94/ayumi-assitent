import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { requireAdmin } from "./guard";
import type { UsageRow } from "./usage-rules";

const d = (v: string | Date | null) => (v ? new Date(v) : null);

/**
 * Rotina de plataforma: roda como dono do banco em todos os salões, igual ao worker de lembretes e à limpeza.
 * "Último uso" = sessão renovada ou login mais recente de quem é membro do salão.
 */
export async function getUsage(month: string): Promise<UsageRow[]> {
  await requireAdmin();
  const rows = await getDb().execute<{
    id: string;
    name: string;
    owner_name: string | null;
    plan: "individual" | "empresa";
    created_at: string | Date;
    last_seen: string | Date | null;
    whatsapp: boolean;
    clients: number;
    appts_month: number;
    appts_created: number;
    system_out: number;
    phone_out: number;
    failed_out: number;
    msgs_in: number;
  }>(sql`
    with b as (
      select (${month}::text || '-01')::timestamp at time zone 'America/Sao_Paulo' as m0,
             ((${month}::text || '-01')::timestamp + interval '1 month') at time zone 'America/Sao_Paulo' as m2
    )
    select t.id, t.name, t.owner_name, t.plan, t.created_at,
      (select greatest(max(s."updatedAt"), max(al.created_at))
         from memberships m
         left join session s on s."userId" = m.user_id
         left join access_log al on al.user_id = m.user_id
        where m.tenant_id = t.id) as last_seen,
      ((t.whatsapp_provider = 'evolution' and t.whatsapp_instance is not null)
        or (t.whatsapp_provider = 'meta' and exists (select 1 from whatsapp_meta_accounts wm where wm.tenant_id = t.id))) as whatsapp,
      (select count(*)::int from clients c where c.tenant_id = t.id and c.anonymized_at is null) as clients,
      (select count(*)::int from appointments a
        where a.tenant_id = t.id and a.status <> 'cancelled' and a.starts_at >= b.m0 and a.starts_at < b.m2) as appts_month,
      (select count(*)::int from appointments a
        where a.tenant_id = t.id and a.status <> 'cancelled' and a.created_at >= b.m0 and a.created_at < b.m2) as appts_created,
      ms.system_out, ms.phone_out, ms.failed_out, ms.msgs_in
    from tenants t
    cross join b
    left join lateral (
      select
        count(*) filter (where m.direction = 'out' and m.kind <> 'phone' and coalesce(m.delivery, '') <> 'failed')::int as system_out,
        count(*) filter (where m.direction = 'out' and m.kind = 'phone')::int as phone_out,
        count(*) filter (where m.direction = 'out' and m.kind <> 'phone' and m.delivery = 'failed')::int as failed_out,
        count(*) filter (where m.direction = 'in')::int as msgs_in
      from messages m
      where m.tenant_id = t.id and m.created_at >= b.m0 and m.created_at < b.m2
    ) ms on true
    order by t.created_at desc`);
  return rows.map((r) => ({
    tenantId: r.id,
    salonName: r.name,
    ownerName: r.owner_name,
    plan: r.plan,
    createdAt: new Date(r.created_at),
    lastSeenAt: d(r.last_seen),
    whatsapp: r.whatsapp,
    clients: r.clients,
    apptsMonth: r.appts_month,
    apptsCreatedMonth: r.appts_created,
    systemMsgsMonth: r.system_out,
    phoneMsgsMonth: r.phone_out,
    failedMsgsMonth: r.failed_out,
    msgsInMonth: r.msgs_in,
  }));
}
