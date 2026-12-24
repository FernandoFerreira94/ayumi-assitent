import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { canOpenPath } from "@/features/team/access";
import { inviteFromCookie } from "@/features/team/invite-server";
import { membershipOf } from "@/features/team/membership";
import { getSession, requireSession } from "./session";
import { redirect } from "next/navigation";
import { ERROR_MESSAGES } from "./errors";
import { isTenantReadOnly } from "./read-only";

export { isTenantReadOnly };

/**
 * Usuário logado + estúdio dele + papel (owner, admin, professional) e a profissional ligada ao login.
 * Sem vínculo, vai para /sem-acesso (nunca ao /login: com a sessão válida o proxy devolve ao app, em círculo). As actions consultam `canAs(...)` de `features/team/permissions`.
 */
export async function requireTenant() {
  const session = await requireSession();
  const m = await membershipOf(session.user.id);
  if (!m) {
    // Conta nova que veio por convite e ainda não confirmou: volta à pergunta "Entrar na equipe de ...?"
    const invite = await inviteFromCookie();
    redirect(invite ? `/convite/${invite}` : "/sem-acesso");
  }
  return {
    userId: session.user.id,
    userName: session.user.name,
    userEmail: session.user.email,
    tenantId: m.tenantId,
    role: m.role,
    professionalId: m.professionalId,
  };
}

/** Estúdio de quem está logado, sem redirecionar: null sem sessão ou sem vínculo (ex.: o dono no /admin). */
export async function findTenantId(): Promise<string | null> {
  const session = await getSession();
  if (!session) return null;
  const rows = await getDb().execute<{ tenant_id: string }>(
    sql`select tenant_id from memberships where user_id = ${session.user.id} limit 1`,
  );
  return rows[0]?.tenant_id ?? null;
}

/** Vínculo de quem está logado (estabelecimento, papel e profissional), sem redirecionar: null sem sessão ou vínculo. */
export async function findMembership() {
  const session = await getSession();
  if (!session) return null;
  const m = await membershipOf(session.user.id);
  return m ? { userId: session.user.id, ...m } : null;
}

/** `requireTenant` para uma tela que o papel pode não abrir: sem permissão, volta ao painel. */
export async function requireTenantFor(pathname: string) {
  const me = await requireTenant();
  if (!canOpenPath(me.role, pathname)) redirect("/agenda");
  return me;
}

/** Erro de quem tenta escrever com a conta em "só consulta" (ou encerrada). `code` é o do catálogo. */
export class AccountReadOnlyError extends Error {
  readonly code = "ACCOUNT_READ_ONLY" as const;
  constructor() {
    super(ERROR_MESSAGES.ACCOUNT_READ_ONLY);
    this.name = "AccountReadOnlyError";
  }
}

/** Como `requireTenant`, mas lança `AccountReadOnlyError` se a conta está só para consulta. Use em toda ação de escrita. */
export async function requireWritableTenant() {
  const t = await requireTenant();
  if (await isTenantReadOnly(t.tenantId)) throw new AccountReadOnlyError();
  return t;
}
