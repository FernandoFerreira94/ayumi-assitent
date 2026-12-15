import "server-only";
import { membersOf } from "@/features/team/membership";
import { appointmentRecipients } from "./recipients";

/**
 * Logins que recebem o push de um atendimento (a profissional dele e dona/gerente). Lê a equipe com getDb: chamar
 * fora de `withTenant`. Se a leitura falhar ou não houver vínculos, `undefined` = todos os aparelhos (melhor repetido
 * do que perder o aviso).
 */
export async function appointmentRecipientsOf(
  tenantId: string,
  professionalId: string | null,
): Promise<Set<string> | undefined> {
  const members = await membersOf(tenantId).catch(() => null);
  return members?.length ? appointmentRecipients(members, professionalId) : undefined;
}
