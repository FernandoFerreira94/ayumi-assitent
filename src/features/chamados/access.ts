// Quem responde o chamado: quem tem acesso ao sistema é respondido lá, e o WhatsApp só avisa (`in_app`).
import { sql, type SQL } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { phoneKey } from "@/features/suporte-ia/identify";

/**
 * O que o telefone prova sobre a pessoa neste salão. Roda como dono do banco (`memberships`); dentro de transação,
 * passe o `tx`.
 *
 * `openedBy`: o único login com este telefone no vínculo ou, fora a dona, no cadastro de profissional. O cadastro
 * da dona não prova que é ela. `inApp`: alguém deste telefone consegue entrar no sistema (um login, o comercial do
 * salão ou um contato que confirmou o e-mail).
 */
export async function phoneAccess(
  db: Pick<Tx, "execute">,
  tenantId: string,
  key: string,
): Promise<{ openedBy: string | null; inApp: boolean }> {
  const same = (phone: string | null) => !!phone && phoneKey(phone) === key;
  const logins = await db.execute<{ user_id: string; role: string; phone: string | null; card_phone: string | null }>(sql`
    select m.user_id, m.role, m.phone_e164 as phone, p.phone_e164 as card_phone
    from memberships m left join professionals p on p.id = m.professional_id and p.tenant_id = m.tenant_id
    where m.tenant_id = ${tenantId}`);
  const authors = logins.filter((l) => same(l.phone) || (l.role !== "owner" && same(l.card_phone)));
  const openedBy = authors.length === 1 ? authors[0]!.user_id : null;
  if (authors.length > 0 || logins.some((l) => same(l.card_phone))) return { openedBy, inApp: true };

  const others = await db.execute<{ phone: string | null }>(sql`
    select business_phone as phone from tenants where id = ${tenantId}
    union all
    select phone from bolha_contacts where tenant_id = ${tenantId} and verified_email_at is not null`);
  return { openedBy: null, inApp: others.some((o) => same(o.phone)) };
}

/** `in_app` que ainda vale: salão encerrado não abre o sistema. `alias` é o nome de `support_tickets` na consulta. */
export function inAppSql(alias: "support_tickets" | "t" | "s"): SQL<boolean> {
  const ticket = sql.raw(alias);
  return sql<boolean>`(${ticket}.in_app and not exists (
    select 1 from tenants closed_salon where closed_salon.id = ${ticket}.tenant_id and closed_salon.closed_at is not null))`;
}
