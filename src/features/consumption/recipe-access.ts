import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";

// Fora do core.ts de propósito: o core entra no grafo do cliente (via agenda → financeiro) e não pode puxar o driver do banco.
/** Só dono edita a receita; quem atende (staff) só usa. Sem vínculo com o estúdio também não. */
export async function canEditRecipe(userId: string, tenantId: string): Promise<boolean> {
  const rows = await getDb().execute<{ role: string }>(
    sql`select role from memberships where user_id = ${userId} and tenant_id = ${tenantId}`,
  );
  return rows[0]?.role === "owner";
}
