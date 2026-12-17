import "server-only";
import { sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import {
  LINK_CODE_MINUTES,
  LINK_DAYS,
  LINK_MAX_CODES_PER_HOUR,
  hashLinkCode,
  isLocked,
  maskPhone,
  newLinkCode,
  type LinkRedeem,
} from "./link-rules";
import type { BolhaLinks } from "./types";

// ── Lado do app (app_user, RLS por estabelecimento) ──────────────────────────────────────────────────────

export type NewLinkCode = { status: "ok"; code: string; expiresAt: Date } | { status: "rate_limited" };

/** Gera o código de 6 dígitos que a pessoa manda no WhatsApp da Bubbly. Guarda só o hash. */
export async function createLinkCode(tenantId: string, userId: string, now: Date): Promise<NewLinkCode> {
  return withTenant(tenantId, async (tx) => {
    const hourAgo = new Date(now.getTime() - 3_600_000).toISOString();
    const [c] = await tx.execute<{ n: number }>(sql`
      select count(*)::int as n from bolha_link_codes where tenant_id = ${tenantId} and created_at > ${hourAgo}`);
    if ((c?.n ?? 0) >= LINK_MAX_CODES_PER_HOUR) return { status: "rate_limited" as const };
    const expiresAt = new Date(now.getTime() + LINK_CODE_MINUTES * 60_000);
    // Código repetido de outro estabelecimento ainda guardado: sorteia de novo (1 em 1 milhão)
    for (let i = 0; i < 5; i++) {
      const code = newLinkCode();
      const ins = await tx.execute(sql`
        insert into bolha_link_codes (code_hash, tenant_id, user_id, expires_at, created_at)
        values (${hashLinkCode(code)}, ${tenantId}, ${userId}, ${expiresAt.toISOString()}, ${now.toISOString()})
        on conflict (code_hash) do nothing
        returning code_hash`);
      if (ins.length) return { status: "ok" as const, code, expiresAt };
    }
    throw new Error("bolha_link_code_collision");
  });
}

/** Números ligados ao estabelecimento, só com o final à mostra. */
export async function listLinks(tenantId: string, now: Date): Promise<{ id: string; masked: string; linkedAt: Date }[]> {
  return withTenant(tenantId, async (tx) => {
    const rows = await tx.execute<{ phone: string; linked_at: Date }>(sql`
      select phone, linked_at from bolha_links where expires_at > ${now.toISOString()} order by linked_at desc`);
    return rows.map((r) => ({ id: r.phone, masked: maskPhone(r.phone), linkedAt: new Date(r.linked_at) }));
  });
}

/** Tira o vínculo de um número do próprio estabelecimento (a RLS barra o de outro). */
export async function unlinkFromApp(tenantId: string, phone: string): Promise<boolean> {
  return withTenant(tenantId, async (tx) => {
    const del = await tx.execute(sql`delete from bolha_links where phone = ${phone} returning phone`);
    return del.length > 0;
  });
}

// ── Lado do bot (webhook da Bolha, dono do banco) ────────────────────────────────────────────────────────

export function dbBolhaLinks(): BolhaLinks {
  const db = () => getDb();
  return {
    async find(phone, now) {
      const [r] = await db().execute<{ tenant_id: string; name: string }>(sql`
        select l.tenant_id, t.name from bolha_links l join tenants t on t.id = l.tenant_id
        where l.phone = ${phone} and l.expires_at > ${now.toISOString()} and t.closed_at is null`);
      return r ? { tenantId: r.tenant_id, tenantName: r.name } : null;
    },

    async redeem(phone, code, now): Promise<LinkRedeem> {
      return db().transaction(async (tx) => {
        const [c] = await tx.execute<{ link_fails: number; link_fails_since: Date | null }>(sql`
          select link_fails, link_fails_since from bolha_contacts where phone = ${phone} for update`);
        const since = c?.link_fails_since ? new Date(c.link_fails_since) : null;
        if (isLocked(c?.link_fails ?? 0, since, now)) return { status: "locked" as const };

        const fail = async (status: "wrong" | "expired") => {
          // Janela de 1 hora: passou, recomeça a contar
          await tx.execute(sql`
            update bolha_contacts set
              link_fails = case when link_fails_since is null or link_fails_since <= ${now.toISOString()}::timestamptz - interval '1 hour'
                                then 1 else link_fails + 1 end,
              link_fails_since = case when link_fails_since is null or link_fails_since <= ${now.toISOString()}::timestamptz - interval '1 hour'
                                then ${now.toISOString()}::timestamptz else link_fails_since end
            where phone = ${phone}`);
          return { status };
        };

        const [row] = await tx.execute<{ tenant_id: string; user_id: string; expires_at: Date; used_at: Date | null }>(sql`
          select tenant_id, user_id, expires_at, used_at from bolha_link_codes
          where code_hash = ${hashLinkCode(code)} for update`);
        if (!row) return fail("wrong");
        if (row.used_at || new Date(row.expires_at) <= now) return fail("expired");

        await tx.execute(sql`update bolha_link_codes set used_at = ${now.toISOString()} where code_hash = ${hashLinkCode(code)}`);
        const until = new Date(now.getTime() + LINK_DAYS * 86_400_000);
        await tx.execute(sql`
          insert into bolha_links (phone, tenant_id, user_id, linked_at, expires_at)
          values (${phone}, ${row.tenant_id}, ${row.user_id}, ${now.toISOString()}, ${until.toISOString()})
          on conflict (phone) do update set tenant_id = excluded.tenant_id, user_id = excluded.user_id,
            linked_at = excluded.linked_at, expires_at = excluded.expires_at`);
        await tx.execute(sql`update bolha_contacts set link_fails = 0, link_fails_since = null where phone = ${phone}`);
        const [t] = await tx.execute<{ name: string }>(sql`select name from tenants where id = ${row.tenant_id}`);
        return { status: "linked" as const, tenantName: t?.name ?? "" };
      });
    },

    async unlink(phone) {
      const del = await db().execute(sql`delete from bolha_links where phone = ${phone} returning phone`);
      return del.length > 0;
    },
  };
}

/** Limpeza: códigos com mais de 1 dia e vínculos vencidos. Chamada junto com `purgeBolha`. */
export async function purgeBolhaLinks(now: Date): Promise<void> {
  const dayAgo = new Date(now.getTime() - 86_400_000).toISOString();
  await getDb().execute(sql`delete from bolha_link_codes where created_at < ${dayAgo}`);
  await getDb().execute(sql`delete from bolha_links where expires_at <= ${now.toISOString()}`);
}
