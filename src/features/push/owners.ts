// Push só para quem paga a conta: avisos de teste e de saldo não vão a gerente nem profissional.
import "server-only";
import { sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { sendToAll, type PushRun } from "./core";
import type { PushPayload } from "./port";
import { pushFromEnv } from "./webpush";

/** Manda o aviso aos aparelhos da dona; sem push configurado, não manda nada. */
export async function pushOwners(tenantId: string, msg: PushPayload): Promise<PushRun> {
  const push = pushFromEnv();
  if (!push) return { sent: 0, removed: 0, failed: 0 };
  const owners = await getDb().execute<{ user_id: string }>(
    sql`select user_id from memberships where tenant_id = ${tenantId} and role = 'owner'`,
  );
  const only = new Set(Array.from(owners, (o) => o.user_id));
  return withTenant(tenantId, (tx) => sendToAll(tx, push, msg, only));
}
