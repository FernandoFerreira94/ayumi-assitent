import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";

/** Estúdio em "só consulta" (`read_only_since`) ou encerrado (`closed_at`): lê tudo, não escreve nem automatiza. */
export async function isTenantReadOnly(tenantId: string): Promise<boolean> {
  const rows = await getDb().execute<{ ro: boolean }>(
    sql`select (read_only_since is not null or closed_at is not null) as ro from tenants where id = ${tenantId}`,
  );
  return rows[0]?.ro === true;
}
