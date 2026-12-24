import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";

/** A pessoa entra com e-mail e senha? Quem só usa Google ou Apple não tem a conta "credential". */
export async function hasPassword(userId: string): Promise<boolean> {
  const [{ total }] = await getDb().execute<{ total: number }>(
    sql`select count(*)::int as total from account
        where "userId" = ${userId} and "providerId" = 'credential' and password is not null`,
  );
  return total > 0;
}
