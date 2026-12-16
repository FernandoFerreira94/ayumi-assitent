import "server-only";
import { withTenant } from "@/db/client";
import { ownAgendaId, type Actor } from "@/features/team/permissions";
import { scopeFor } from "./scope";

/**
 * `scopeFor` para quem está fora de uma transação (páginas). Dona e gerente nem abrem transação: o salão de uma
 * pessoa só faz as mesmas consultas de antes.
 */
export async function clientScopeOf(me: Actor & { tenantId: string }): Promise<string | undefined> {
  if (!ownAgendaId(me)) return undefined;
  return withTenant(me.tenantId, (tx) => scopeFor(tx, me));
}
