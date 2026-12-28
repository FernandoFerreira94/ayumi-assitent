import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { queueExit } from "@/features/billing/exit";
import { loadWaTenant, type WaTenant } from "@/features/messaging/provider";

export type DeleteDeps = {
  revokeGoogle: (userId: string) => Promise<void>;
  revokeApple: (userId: string) => Promise<void>;
  disconnect: (wa: WaTenant) => Promise<void>;
};

/** Texto que a pessoa digita para confirmar (botão só libera com ele). */
export const DELETE_CONFIRM = "EXCLUIR";

/** Os estabelecimentos que somem com a conta desta pessoa. */
export async function ownedTenantIds(userId: string): Promise<string[]> {
  const rows = await getDb().execute<{ id: string }>(sql`
    select t.id from tenants t
    join memberships m on m.tenant_id = t.id
    where m.user_id = ${userId} and m.role = 'owner'`);
  return Array.from(rows, (r) => r.id);
}

/**
 * Exclui a conta (LGPD): revoga o Google e a Apple, apaga a instância do WhatsApp e apaga os estúdios de que a pessoa
 * é dona (cascata leva clientes, agenda, conversas, despesas, avisos e push) e o usuário (sessões e logins).
 * A cobrança do plano é cancelada pela fila gravada na mesma transação; devolve os ids das tarefas (`runExitTasks`).
 * Roda como dono do banco: apaga tenants e o usuário, que o papel do app não pode apagar.
 */
export async function deleteAccountData(userId: string, deps: DeleteDeps): Promise<string[]> {
  const db = getDb();
  const owned = await ownedTenantIds(userId);
  // Fora do banco primeiro; falha aqui não impede apagar os dados
  await deps.revokeGoogle(userId).catch(() => undefined);
  await deps.revokeApple(userId).catch(() => undefined);
  for (const id of owned) {
    const wa = await loadWaTenant(db, id);
    if (wa) await deps.disconnect(wa).catch(() => undefined);
  }
  return db.transaction(async (tx) => {
    const tasks = await queueExit(tx, owned, new Date());
    for (const id of owned) await tx.execute(sql`delete from tenants where id = ${id}`);
    await tx.execute(sql`delete from "user" where id = ${userId}`);
    return tasks;
  });
}
