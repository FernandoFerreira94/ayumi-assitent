import { and, eq, sql, type SQL } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { clients } from "@/db/schema";
import { getFeatures } from "@/features/salon/features";
import { ownAgendaId, type Actor } from "@/features/team/permissions";

/**
 * Recorte "clientes da profissional" (§5 [call]): as que ela já atendeu (qualquer atendimento com ela) ou cadastrou.
 * `undefined` = sem recorte (todas as do salão, como sempre). A RLS continua só por salão: o recorte é regra de app.
 */
export function clientScope(professionalId: string | undefined): SQL | undefined {
  if (!professionalId) return undefined;
  return sql`(exists (select 1 from appointments sa where sa.client_id = ${clients.id} and sa.professional_id = ${professionalId})
    or ${clients.createdByProfessionalId} = ${professionalId})`;
}

/**
 * Profissional a recortar na lista de clientes do login, ou `undefined` (todas). Dona e gerente: todas. Profissional:
 * só as dela, a não ser que a dona tenha ligado "profissional vê todas as clientes" em Recursos. Login de profissional
 * sem profissional ligada (o antigo `staff`) segue o `ownAgendaId`: sem recorte, como a agenda dele.
 */
export async function scopeFor(tx: Tx, actor: Actor): Promise<string | undefined> {
  const own = ownAgendaId(actor);
  if (!own) return undefined;
  return (await getFeatures(tx)).professionalSeesAllClients ? undefined : own;
}

/** A cliente está no recorte? Sem recorte, sempre (a RLS já limita ao salão). */
export async function inClientScope(tx: Tx, clientId: string, scopeId: string | undefined): Promise<boolean> {
  if (!scopeId) return true;
  const [row] = await tx
    .select({ id: clients.id })
    .from(clients)
    .where(and(eq(clients.id, clientId), clientScope(scopeId)))
    .limit(1);
  return !!row;
}
