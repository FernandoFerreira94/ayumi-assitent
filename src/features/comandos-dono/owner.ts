import "server-only";
// Número do dono do produto, guardado na linha única do contato de suporte. Só vale enquanto quem o salvou é admin.
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { isPlatformAdmin } from "@/features/admin/access";
import { DEFAULT_SUPPORT_PHONE } from "@/features/support/contact-rules";
import { errCode, log } from "@/lib/log";

export type Owner = { phone: string; userId: string };

/** Nunca lança: sem leitura, não há dono e a mensagem segue o atendimento comum. */
export async function getOwner(): Promise<Owner | null> {
  try {
    const [r] = await getDb().execute<{ phone: string | null; user_id: string | null }>(
      sql`select owner_phone_e164 as phone, owner_user_id as user_id from platform_support_contact`,
    );
    return r?.phone && isPlatformAdmin(r.user_id) ? { phone: r.phone, userId: r.user_id! } : null;
  } catch (e) {
    log("warn", "owner_phone_read_failed", errCode(e));
    return null;
  }
}

export async function setOwner(phoneE164: string, userId: string): Promise<void> {
  await getDb().execute(sql`
    insert into platform_support_contact (phone_e164, updated_by, owner_phone_e164, owner_user_id)
    values (${DEFAULT_SUPPORT_PHONE}, ${userId}, ${phoneE164}, ${userId})
    on conflict (id) do update
      set owner_phone_e164 = excluded.owner_phone_e164, owner_user_id = excluded.owner_user_id,
          updated_by = excluded.updated_by, updated_at = now()`);
}

/** Desliga e cancela o que estava esperando o "sim". */
export async function clearOwner(): Promise<void> {
  await getDb().transaction(async (tx) => {
    await tx.execute(sql`update platform_support_contact set owner_phone_e164 = null, owner_user_id = null`);
    await tx.execute(sql`
      update owner_wa_requests set status = 'canceled', decided_at = now() where status in ('draft', 'pending')`);
  });
}
