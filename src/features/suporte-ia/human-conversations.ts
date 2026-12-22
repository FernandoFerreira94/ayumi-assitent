import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";

export type HumanConversation = { phone: string; humanUntil: string };

/** Conversas em que a Bubbly está calada porque o dono assumiu ou foi chamado: mais recentes primeiro. */
export async function listHumanConversations(now: Date): Promise<HumanConversation[]> {
  const rows = await getDb().execute<{ phone: string; human_until: Date }>(sql`
    select phone, human_until from bolha_contacts
    where human_until > ${now.toISOString()}
    order by last_message_at desc limit 50`);
  return Array.from(rows).map((r) => ({ phone: r.phone, humanUntil: new Date(r.human_until).toISOString() }));
}
