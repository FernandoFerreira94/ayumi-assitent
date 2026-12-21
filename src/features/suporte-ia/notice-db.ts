import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { messagingForInstance } from "@/features/messaging/evolution";
import { SUPPORT_INSTANCE } from "@/features/support/wa-instance";
import { phoneKey } from "./identify";
import type { NoticeDeps } from "./notice";

type ContactRow = { phone: string; opted_out_at: Date | null };

/** Conversas desse número: o WhatsApp às vezes entrega o telefone sem o nono dígito, então compara pela chave. */
async function contactsOf(phone: string): Promise<ContactRow[]> {
  const key = phoneKey(phone);
  const rows = await getDb().execute<ContactRow>(sql`
    select phone, opted_out_at from bolha_contacts where right(phone, 8) = ${key.slice(-8)}
    order by last_message_at desc`);
  return Array.from(rows).filter((r) => phoneKey(r.phone) === key);
}

/** Dependências reais do aviso ativo: só liga com `SUPPORT_NOTICES_ENABLED=true`; `port` é null sem a Evolution configurada. */
export function dbNoticeDeps(
  env: Record<string, string | undefined> = process.env,
  now = () => new Date(),
): NoticeDeps {
  return {
    enabled: env.SUPPORT_NOTICES_ENABLED === "true",
    port: messagingForInstance(SUPPORT_INSTANCE),
    now,

    async owner(tenantId) {
      const [r] = await getDb().execute<{ phone: string | null; name: string | null; studio: string }>(sql`
        select coalesce(nullif(m.phone_e164, ''), nullif(t.business_phone, '')) as phone, u.name, t.name as studio
        from memberships m join tenants t on t.id = m.tenant_id join "user" u on u.id = m.user_id
        where m.tenant_id = ${tenantId} and m.role = 'owner' order by u."createdAt" limit 1`);
      if (!r?.phone) return null;
      return { phone: r.phone, name: r.name?.trim().split(/\s+/)[0] || r.studio };
    },

    optedOut: async (phone) => (await contactsOf(phone)).some((c) => c.opted_out_at),

    async claim(notice, at) {
      const [known] = await contactsOf(notice.phone);
      const phone = known?.phone ?? notice.phone;
      return getDb().transaction(async (tx) => {
        await tx.execute(sql`
          insert into bolha_contacts (phone, first_seen_at, last_message_at)
          values (${phone}, ${at.toISOString()}, ${at.toISOString()})
          on conflict (phone) do update set last_message_at = excluded.last_message_at`);
        const ins = await tx.execute(sql`
          insert into bolha_messages (id, phone, role, kind, text, created_at)
          values (${notice.id}, ${phone}, 'out', 'notice', ${notice.text}, ${at.toISOString()})
          on conflict (id) do nothing returning id`);
        return ins.length > 0;
      });
    },

    async release(id) {
      await getDb().execute(sql`delete from bolha_messages where id = ${id} and kind = 'notice'`);
    },
  };
}
