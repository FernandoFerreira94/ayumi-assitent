import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { glassEnabled, glassForVisitors } from "@/features/glass/flag";

type Env = Record<string, string | undefined>;

/** O link não tem login: no modo `admin`, quem tem a chave do vidro é o dono do estabelecimento. */
export async function linkGlass(tenantId: string, env: Env = process.env): Promise<boolean> {
  if (env.LIQUID_GLASS !== "admin") return glassForVisitors(env);
  const owners = await getDb().execute<{ user_id: string }>(
    sql`select user_id from memberships where tenant_id = ${tenantId} and role = 'owner'`,
  );
  return owners.some((o) => glassEnabled(o.user_id, env));
}
