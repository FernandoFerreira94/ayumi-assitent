import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Actor } from "./permissions";

export type Membership = Actor & { tenantId: string };

/** O vínculo do login com o salão (um só por pessoa: índice único em `memberships.user_id`). */
export async function membershipOf(userId: string): Promise<Membership | null> {
  const rows = await getDb().execute<{ tenant_id: string; role: Membership["role"]; professional_id: string | null }>(
    sql`select tenant_id, role, professional_id from memberships where user_id = ${userId}`,
  );
  const m = rows[0];
  return m ? { tenantId: m.tenant_id, role: m.role, professionalId: m.professional_id } : null;
}

type MemberRow = { user_id: string; role: Membership["role"]; professional_id: string | null; name: string | null };

/**
 * Todos os logins do salão com o papel, a profissional e o nome do login (a tabela memberships só o papel dono do
 * banco lê).
 */
export async function membersOf(
  tenantId: string,
): Promise<{ userId: string; role: Membership["role"]; professionalId: string | null; name: string | null }[]> {
  const rows = await getDb().execute<MemberRow>(
    sql`select m.user_id, m.role, m.professional_id, u.name
        from memberships m left join "user" u on u.id = m.user_id where m.tenant_id = ${tenantId}`,
  );
  return (rows as unknown as MemberRow[]).map((r) => ({
    userId: r.user_id,
    role: r.role,
    professionalId: r.professional_id,
    name: r.name,
  }));
}

/**
 * Grava o papel de um login do salão (gerente ↔ profissional). Nunca mexe no papel de dona nem em login de outro
 * salão: o filtro vai no próprio UPDATE. Devolve se alguma linha mudou.
 */
export async function writeMemberRole(
  tenantId: string,
  userId: string,
  role: Exclude<Membership["role"], "owner">,
  professionalId: string | null,
): Promise<boolean> {
  const rows = await getDb().execute(
    sql`update memberships set role = ${role}, professional_id = ${professionalId}
        where user_id = ${userId} and tenant_id = ${tenantId} and role <> 'owner' returning user_id`,
  );
  return rows.length > 0;
}
