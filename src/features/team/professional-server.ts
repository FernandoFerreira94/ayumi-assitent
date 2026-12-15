import "server-only";
import { withTenant } from "@/db/client";
import { defaultProfessionalId } from "./professional";

/**
 * Profissional cuja agenda de fora (Google, link do iPhone, iCloud) o login gerencia: a ligada ao login;
 * owner/admin sem profissional ligada usam a padrão do salão, como nas demais telas.
 */
export async function calendarProfessionalId(actor: {
  tenantId: string;
  professionalId: string | null;
}): Promise<string> {
  if (actor.professionalId) return actor.professionalId;
  return withTenant(actor.tenantId, (tx) => defaultProfessionalId(tx, actor.tenantId));
}
