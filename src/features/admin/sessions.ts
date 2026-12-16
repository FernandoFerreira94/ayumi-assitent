import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";

/** Outras sessões abertas desta conta (fora a atual), ainda válidas. */
export async function countOtherSessions(userId: string, sessionId: string): Promise<number> {
  const rows = await getDb().execute<{ n: number }>(
    sql`select count(*)::int as n from session where "userId" = ${userId} and id <> ${sessionId} and "expiresAt" > now()`,
  );
  return rows[0]?.n ?? 0;
}

/** Encerra as outras sessões. Sem cache de sessão no cookie: vale na hora. */
export async function deleteOtherSessions(userId: string, sessionId: string): Promise<number> {
  const rows = await getDb().execute<{ id: string }>(
    sql`delete from session where "userId" = ${userId} and id <> ${sessionId} returning id`,
  );
  return rows.length;
}
