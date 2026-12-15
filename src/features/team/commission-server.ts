import "server-only";
import { sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { commissionsForMonth, type CommissionRow } from "./commission";

/**
 * Profissional da dona do salão: a ligada ao login dela; sem ligação, a padrão (`first_professional_of`).
 * `memberships` só o dono do banco lê, por isso fora da transação do salão. Null: salão sem dona (não acontece).
 */
export async function ownerProfessionalOf(tenantId: string): Promise<string | null> {
  const rows = await getDb().execute<{ id: string | null }>(sql`
    select coalesce(m.professional_id, first_professional_of(m.tenant_id)) as id
    from memberships m where m.tenant_id = ${tenantId} and m.role = 'owner'
    order by (m.professional_id is not null) desc limit 1`);
  return rows[0]?.id ?? null;
}

/**
 * Comissão do mês para a folha da equipe: limites de Brasília e sem a profissional da própria dona (pedida pelo
 * id, vem). A dona é lida antes de abrir a transação do salão.
 */
export async function loadCommissions(tenantId: string, ym: string, professionalId?: string): Promise<CommissionRow[]> {
  const owner = professionalId ? null : await ownerProfessionalOf(tenantId);
  return withTenant(tenantId, (tx) => commissionsForMonth(tx, ym, professionalId, owner));
}
