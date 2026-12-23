import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { ErrorCode } from "@/lib/errors";
import { hashInviteToken, isInviteToken } from "./invite";

/**
 * Convite sem entrada implícita: o cadastro nunca põe ninguém num salão alheio. Com um convite válido no cookie,
 * a conta nova só deixa de ganhar o próprio estúdio e fica esperando a confirmação em /convite/<token>
 * ("Entrar na equipe de ...?"). Quem decide é `acceptInvite`, chamada pelo botão Confirmar.
 */

/** O convite ainda vale (existe, não usado, não expirado)? Lido por `team_invite_preview` (SECURITY DEFINER). */
export async function inviteIsValid(token: string | null | undefined): Promise<boolean> {
  if (!token || !isInviteToken(token)) return false;
  const rows = await getDb().execute<{ state: string }>(
    sql`select state from team_invite_preview(${hashInviteToken(token)})`,
  );
  return rows[0]?.state === "valid";
}

/**
 * Primeiro acesso de quem não veio por convite: cria o estúdio, a profissional da dona (nome dela) e o vínculo de
 * dona já ligado a essa profissional, num comando só (como o backfill da 0073). Sem a ligação, a Equipe mostraria a
 * profissional da dona como "sem acesso" e daria para convidar outra pessoa para a agenda dela. O estabelecimento
 * nasce sem nome: o primeiro acesso é quem pergunta.
 */
export async function createOwnStudio(user: { id: string; name: string }): Promise<void> {
  await getDb().execute(sql`
    -- 2º aviso nasce desligado (a coluna tem default 3, das contas antigas)
    with t as (insert into tenants (name, second_reminder_hours) values ('', null) returning id),
    p as (
      insert into professionals (tenant_id, display_name)
      select id, coalesce(nullif(btrim(${user.name}), ''), 'Profissional') from t
      returning id, tenant_id
    )
    insert into memberships (user_id, tenant_id, role, professional_id) select ${user.id}, tenant_id, 'owner', id from p`);
}

export type SignupOutcome = "own_studio" | "awaiting_invite";

/**
 * Depois de criar a conta (Google ou e-mail): convite válido no cookie = não cria estúdio e não entra em salão
 * nenhum (a pessoa confirma depois); sem convite = estúdio próprio, como sempre.
 */
export async function onUserCreated(user: { id: string; name: string }, inviteToken: string | null): Promise<SignupOutcome> {
  if (await inviteIsValid(inviteToken)) return "awaiting_invite";
  await createOwnStudio(user);
  return "own_studio";
}

const INVITE_CODES = ["INVITE_USED", "INVITE_EXPIRED", "INVITE_INVALID", "INVITE_EMAIL", "INVITE_HAS_SALON", "INVITE_LOCKED", "INVITE_CODE_REQUIRED"] as const;

/**
 * Confirmação explícita: valida no banco (existe, não usado, não expirado, e-mail igual se o convite tem e-mail,
 * conta ainda sem salão) e cria o vínculo, tudo em `accept_team_invite`.
 */
export async function acceptInvite(
  token: string,
  userId: string,
): Promise<{ ok: true; tenantId: string } | { ok: false; code: ErrorCode }> {
  if (!isInviteToken(token)) return { ok: false, code: "INVITE_INVALID" };
  try {
    const rows = await getDb().execute<{ t: string }>(
      sql`select accept_team_invite(${hashInviteToken(token)}, ${userId}) as t`,
    );
    return { ok: true, tenantId: rows[0]!.t };
  } catch (e) {
    // drizzle embrulha o erro do Postgres: o RAISE fica na causa
    const cause = e instanceof Error ? (e.cause as Error | undefined) : undefined;
    const msg = `${e instanceof Error ? e.message : ""} ${cause?.message ?? ""}`;
    const code = INVITE_CODES.find((c) => msg.includes(c));
    return { ok: false, code: code ?? "UNKNOWN" };
  }
}
