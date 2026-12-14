import type { Tx } from "@/db/client";
import type { Actor } from "@/features/team/permissions";
import { inClientScope, scopeFor } from "./scope";

/** Profissional só age sobre quem está no recorte dela (dona e gerente: sem recorte, sem consulta). */
export async function allInScope(tx: Tx, me: Actor, ids: string[]): Promise<boolean> {
  const scopeId = await scopeFor(tx, me);
  for (const id of ids) if (!(await inClientScope(tx, id, scopeId))) return false;
  return true;
}
