import "server-only";
// Dias grátis dados pelo dono do produto: somar ao teste de quem já tem conta ou aplicar a reserva de quem chega.
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { phoneKey } from "@/features/suporte-ia/identify";
import { errCode, log } from "@/lib/log";

const DAY_MS = 86_400_000;
const addDays = (d: Date, days: number) => new Date(d.getTime() + days * DAY_MS);
const latest = (a: Date, b: Date) => (a > b ? a : b);

/** Conta que já existe: os dias somam ao fim do teste, ou a hoje se ele venceu. */
export const extendedEnd = (currentEnd: Date, days: number, now: Date): Date => addDays(latest(currentEnd, now), days);

/** Reserva: contada do cadastro, nunca menos que o teste padrão. */
export const reservedEnd = (currentEnd: Date, createdAt: Date, days: number): Date =>
  latest(currentEnd, addDays(createdAt, days));

export type GrantRefusal = "not_found" | "closed" | "subscribed" | "test_account";
type Dates = { currentEnd: Date; createdAt: Date };
export type GrantCheck = ({ ok: true } & Dates) | { ok: false; reason: GrantRefusal };
type Db = Pick<ReturnType<typeof getDb>, "execute">;

/** Assinatura que existe ou já existiu fica de fora: quem assina ganha cortesia pelo Admin. */
export async function canGrantTrial(db: Db, tenantId: string, now: Date, lock = false): Promise<GrantCheck> {
  const [t] = await db.execute<{ closed: boolean; test: boolean; ends: string | Date; created: string | Date }>(sql`
    select closed_at is not null as closed, billing_test as test, trial_ends_at as ends, created_at as created
    from tenants where id = ${tenantId} ${lock ? sql`for update` : sql``}`);
  if (!t) return { ok: false, reason: "not_found" };
  if (t.closed) return { ok: false, reason: "closed" };
  if (t.test) return { ok: false, reason: "test_account" };
  const [sub] = await db.execute(sql`
    select 1 from billing_subscriptions where tenant_id = ${tenantId}
      and (status in ('active', 'past_due', 'canceled')
        or (status = 'pending' and created_at > ${now.toISOString()}::timestamptz - interval '24 hours'))
    limit 1`);
  if (sub) return { ok: false, reason: "subscribed" };
  return { ok: true, currentEnd: new Date(t.ends), createdAt: new Date(t.created) };
}

/** Só dentro de transação: trava a linha, confere de novo e libera a conta que estava em só consulta. */
export async function setTrialEnd(
  tx: Db,
  tenantId: string,
  compute: (t: Dates) => Date,
  now: Date,
): Promise<{ ok: true; endsAt: Date } | { ok: false; reason: GrantRefusal }> {
  const check = await canGrantTrial(tx, tenantId, now, true);
  if (!check.ok) return check;
  const endsAt = compute(check);
  await tx.execute(sql`
    update tenants set trial_ends_at = ${endsAt.toISOString()}::timestamptz,
      read_only_since = null, purge_at = null, purge_warned_at = null, trial_warned_at = null, trial_last_day_at = null
    where id = ${tenantId}`);
  return { ok: true, endsAt };
}

class Refused extends Error {}

/**
 * Aplica a reserva de um contato à conta que acabou de informar o mesmo telefone ou confirmar o mesmo e-mail.
 * Cada contato e cada conta valem uma vez. Nunca lança: falha não pode atrapalhar o primeiro acesso.
 */
export async function applyReservedGrant(tenantId: string, now = new Date()): Promise<boolean> {
  try {
    const db = getDb();
    const owners = await db.execute<{ business: string | null; phone: string | null; email: string; verified: boolean }>(sql`
      select t.business_phone as business, m.phone_e164 as phone, u.email, u."emailVerified" as verified
      from tenants t join memberships m on m.tenant_id = t.id and m.role = 'owner'
      join "user" u on u.id = m.user_id where t.id = ${tenantId}`);
    const br = (p: string | null) => (p?.startsWith("+55") ? phoneKey(p) : null);
    const phones = new Set(owners.flatMap((o) => [br(o.business), br(o.phone)]).filter(Boolean));
    const emails = new Set(owners.filter((o) => o.verified).map((o) => o.email.toLowerCase()));
    const leads = await db.execute<{ id: string; phone: string | null; email: string | null; days: number }>(sql`
      select id, phone_e164 as phone, email, grant_days as days from platform_leads
      where grant_days is not null and grant_applied_at is null order by granted_at`);
    const lead = Array.from(leads).find(
      (l) => (br(l.phone) && phones.has(br(l.phone))) || (l.email && emails.has(l.email.toLowerCase())),
    );
    if (!lead) return false;
    return await db.transaction(async (tx) => {
      const claimed = await tx.execute(sql`
        update platform_leads set grant_applied_at = ${now.toISOString()}, tenant_id = ${tenantId}, updated_at = now()
        where id = ${lead.id} and grant_applied_at is null
          and not exists (select 1 from platform_leads where tenant_id = ${tenantId} and grant_applied_at is not null)
        returning id`);
      if (!claimed.length) return false;
      const r = await setTrialEnd(tx, tenantId, (t) => reservedEnd(t.currentEnd, t.createdAt, lead.days), now);
      if (!r.ok) throw new Refused();
      return true;
    });
  } catch (e) {
    if (!(e instanceof Refused)) log("error", "trial_grant_apply_failed", errCode(e));
    return false;
  }
}
