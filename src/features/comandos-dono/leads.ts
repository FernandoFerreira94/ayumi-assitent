import "server-only";
// Contatos que o dono salva pelo WhatsApp (ainda sem conta, ou ligados a uma).
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { phoneKey } from "@/features/suporte-ia/identify";

export type LeadInput = { name: string; phone: string | null; email: string | null; note: string | null };
export type LeadRow = LeadInput & {
  id: string;
  tenantId: string | null;
  grantDays: number | null;
  grantAppliedAt: Date | null;
  welcomedAt: Date | null;
  createdAt: Date;
};
type Db = Pick<ReturnType<typeof getDb>, "execute">;

/** Só dentro de transação. O mesmo telefone ou e-mail atualiza o contato; dados de dois contatos conflitam. */
export async function upsertLead(tx: Db, lead: LeadInput): Promise<{ id: string; tenantId: string | null } | "conflict"> {
  const email = lead.email?.toLowerCase() ?? null;
  const found = await tx.execute<{ id: string; tenant_id: string | null }>(sql`
    select id, tenant_id from platform_leads
    where phone_e164 = ${lead.phone} or lower(email) = ${email} for update`);
  if (found.length > 1) return "conflict";
  const [hit] = found;
  if (hit) {
    await tx.execute(sql`
      update platform_leads set name = ${lead.name}, phone_e164 = coalesce(${lead.phone}, phone_e164),
        email = coalesce(${email}, email), note = coalesce(${lead.note}, note), updated_at = now()
      where id = ${hit.id}`);
    return { id: hit.id, tenantId: hit.tenant_id };
  }
  const [row] = await tx.execute<{ id: string }>(sql`
    insert into platform_leads (name, phone_e164, email, note) values (${lead.name}, ${lead.phone}, ${email}, ${lead.note})
    returning id`);
  return { id: row!.id, tenantId: null };
}

/** Dias esperando o cadastro. Uma reserva nova substitui a anterior. */
export async function reserveGrant(tx: Db, leadId: string, days: number, now: Date): Promise<void> {
  await tx.execute(sql`
    update platform_leads set grant_days = ${days}, granted_at = ${now.toISOString()}, grant_applied_at = null, updated_at = now()
    where id = ${leadId}`);
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, "\\$&");

export function toLead(r: Record<string, unknown>): LeadRow {
  const date = (v: unknown) => (v ? new Date(v as string) : null);
  return {
    id: r.id as string,
    name: r.name as string,
    phone: r.phone_e164 as string | null,
    email: r.email as string | null,
    note: r.note as string | null,
    tenantId: r.tenant_id as string | null,
    grantDays: r.grant_days as number | null,
    grantAppliedAt: date(r.grant_applied_at),
    welcomedAt: date(r.welcomed_at),
    createdAt: date(r.created_at)!,
  };
}

/** Até 5 contatos por nome, telefone ou e-mail. */
export async function findLeads(term: string): Promise<LeadRow[]> {
  const t = term.trim();
  if (!t) return [];
  const digits = t.replace(/\D/g, "");
  const like = `%${escapeLike(t)}%`;
  const byPhone = digits.length >= 4 ? sql`or phone_e164 like ${`%${digits}%`}` : sql``;
  const rows = await getDb().execute(sql`
    select * from platform_leads where name ilike ${like} or email ilike ${like} ${byPhone}
    order by updated_at desc limit 5`);
  return Array.from(rows).map(toLead);
}

/** Contas com este telefone (estabelecimento ou dona) ou com este e-mail confirmado da dona. */
export async function findAccounts(q: { phone: string | null; email: string | null }): Promise<string[]> {
  const key = q.phone?.startsWith("+55") ? phoneKey(q.phone) : null;
  const rows = await getDb().execute<{ id: string; business: string | null; phone: string | null; email: string; verified: boolean }>(sql`
    select t.id, t.business_phone as business, m.phone_e164 as phone, u.email, u."emailVerified" as verified
    from tenants t join memberships m on m.tenant_id = t.id and m.role = 'owner' join "user" u on u.id = m.user_id
    where ${key ? sql`right(regexp_replace(coalesce(t.business_phone, ''), '\D', '', 'g'), 8) = ${key.slice(-8)}
        or right(regexp_replace(coalesce(m.phone_e164, ''), '\D', '', 'g'), 8) = ${key.slice(-8)} or ` : sql``}
      lower(u.email) = ${q.email?.toLowerCase() ?? ""}`);
  const same = (p: string | null) => !!key && !!p?.startsWith("+55") && phoneKey(p) === key;
  const email = q.email?.toLowerCase();
  return [...new Set(Array.from(rows).filter((r) => same(r.business) || same(r.phone) || (r.verified && r.email.toLowerCase() === email)).map((r) => r.id))];
}

/** Os 50 mais novos, para o /admin. */
export async function listLeads(): Promise<LeadRow[]> {
  const rows = await getDb().execute(sql`select * from platform_leads order by created_at desc limit 50`);
  return Array.from(rows).map(toLead);
}
