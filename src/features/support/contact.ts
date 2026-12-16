import "server-only";
// Número do WhatsApp do suporte: linha única, lida e escrita só pelo servidor como dono do banco.
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { errCode, log } from "@/lib/log";
import { DEFAULT_SUPPORT_PHONE } from "./contact-rules";

/** Nunca lança: a ajuda precisa abrir mesmo sem a tabela (código no ar antes da migration). */
export async function getSupportPhone(): Promise<string> {
  try {
    const [row] = await getDb().execute<{ phone_e164: string }>(sql`select phone_e164 from platform_support_contact`);
    return row?.phone_e164 ?? DEFAULT_SUPPORT_PHONE;
  } catch (e) {
    log("warn", "support_phone_read_failed", errCode(e));
    return DEFAULT_SUPPORT_PHONE;
  }
}

export async function setSupportPhone(e164: string, userId: string): Promise<void> {
  await getDb().execute(sql`
    insert into platform_support_contact (phone_e164, updated_by) values (${e164}, ${userId})
    on conflict (id) do update
      set phone_e164 = excluded.phone_e164, updated_by = excluded.updated_by, updated_at = now()`);
}
