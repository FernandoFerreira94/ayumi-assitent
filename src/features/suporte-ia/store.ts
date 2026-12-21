import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { phoneKey, type SenderLookup, type TenantRef } from "./identify";

type Row = { id: string; name: string; phone: string | null };

/** Pré-filtra no banco pelos 8 últimos dígitos e confirma a chave completa (com DDD) aqui. */
function matching(rows: Row[], phone: string): TenantRef[] {
  const key = phoneKey(phone);
  const seen = new Set<string>();
  const out: TenantRef[] = [];
  for (const r of rows) {
    if (!r.phone || phoneKey(r.phone) !== key || seen.has(r.id)) continue;
    seen.add(r.id);
    out.push({ id: r.id, name: r.name });
  }
  return out;
}

const last8 = (phone: string) => phoneKey(phone).slice(-8);

/**
 * Telefone do dono = `tenants.business_phone` (comercial) ou `memberships.phone_e164` com role 'owner'
 * (o pessoal, do primeiro acesso). Da profissional = `professionals.phone_e164` ou a membership 'professional'.
 * Estúdio fechado ou só leitura continua aparecendo: a pessoa ainda pode pedir ajuda.
 */
export function dbSenderLookup(): SenderLookup {
  return {
    async owners(phone) {
      const tail = last8(phone);
      if (tail.length < 8) return [];
      const rows = await getDb().execute<Row>(sql`
        select id, name, business_phone as phone from tenants
        where right(regexp_replace(coalesce(business_phone, ''), '\D', '', 'g'), 8) = ${tail}
        union all
        select t.id, t.name, m.phone_e164 from memberships m join tenants t on t.id = m.tenant_id
        where m.role = 'owner'
          and right(regexp_replace(coalesce(m.phone_e164, ''), '\D', '', 'g'), 8) = ${tail}
        order by name`);
      return matching(rows, phone);
    },
    async staff(phone) {
      const tail = last8(phone);
      if (tail.length < 8) return [];
      const rows = await getDb().execute<Row>(sql`
        select t.id, t.name, p.phone_e164 as phone
        from professionals p join tenants t on t.id = p.tenant_id
        where right(regexp_replace(coalesce(p.phone_e164, ''), '\D', '', 'g'), 8) = ${tail}
        union all
        select t.id, t.name, m.phone_e164 from memberships m join tenants t on t.id = m.tenant_id
        where m.role = 'professional'
          and right(regexp_replace(coalesce(m.phone_e164, ''), '\D', '', 'g'), 8) = ${tail}
        order by name`);
      return matching(rows, phone);
    },
  };
}

/** Estúdio escolhido para a conversa (quando o número tem mais de um); null limpa. */
export async function setContactTenant(phone: string, tenantId: string | null): Promise<void> {
  await getDb().execute(sql`update bolha_contacts set tenant_id = ${tenantId} where phone = ${phone}`);
}

export async function getContactTenant(phone: string): Promise<string | null> {
  const rows = await getDb().execute<{ tenant_id: string | null }>(
    sql`select tenant_id from bolha_contacts where phone = ${phone}`,
  );
  return rows[0]?.tenant_id ?? null;
}
