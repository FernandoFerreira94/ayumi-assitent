import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { appointments, tenants } from "@/db/schema";
import {
  revokeToken,
  googleCalendar,
  googleCalendarReader,
  GoogleApiError,
  GoogleAuthError,
  refreshAccessToken,
  type CalendarPort,
} from "./calendar";
import { readToken, writeToken } from "./token-crypto";
import { importGoogleEvents } from "./import";
import { hasCalendarScope } from "./scope";
import { syncAppointment, type SyncResult } from "./sync";

type AccountRow = {
  id: string;
  userId: string;
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: Date | string | null;
  scope: string | null;
};

/**
 * Conta Google da profissional: a do login ligado a ela (`memberships.professional_id`). Profissional sem login,
 * ou com login sem Google, devolve null (não sincroniza, sem erro). Dona sem profissional ligada (cadastro novo)
 * vale para a profissional padrão do salão, a mesma que recebe a agenda quando ninguém escolhe.
 * Lê `professionals` como dono do banco só para achar a padrão (mesma regra de `default_professional_id`).
 */
export async function professionalGoogleAccount(professionalId: string): Promise<AccountRow | null> {
  const row = await professionalGoogleAccountRaw(professionalId);
  if (!row) return null;
  return { ...row, accessToken: await readToken(row.accessToken), refreshToken: await readToken(row.refreshToken) };
}

/** A mesma conta de `professionalGoogleAccount`, com os tokens ainda cifrados (desconectar lê sem lançar). */
export async function professionalGoogleAccountRaw(professionalId: string): Promise<AccountRow | null> {
  const rows = await getDb().execute<AccountRow>(sql`
    select a.id, a."userId" as "userId", a."accessToken" as "accessToken", a."refreshToken" as "refreshToken",
           a."accessTokenExpiresAt" as "expiresAt", a.scope
    from account a join memberships m on m.user_id = a."userId"
    where a."providerId" = 'google' and (
      m.professional_id = ${professionalId}
      or (m.professional_id is null and m.role = 'owner' and ${professionalId}::uuid = (
        select p.id from professionals p where p.tenant_id = m.tenant_id order by p.position, p.created_at limit 1))
    )
    order by (m.professional_id is not null) desc
    limit 1`);
  return rows[0] ?? null;
}

/** Token de acesso do Google da profissional, renovando quando preciso. Null = Google não conectado. */
export async function googleAccessToken(professionalId: string): Promise<string | null> {
  const acc = await professionalGoogleAccount(professionalId);
  if (!acc || (!acc.accessToken && !acc.refreshToken)) return null;
  let token = acc.accessToken;
  const stale = !token || (acc.expiresAt && new Date(acc.expiresAt).getTime() < Date.now() + 60_000);
  if (stale) {
    if (!acc.refreshToken) throw new GoogleAuthError("sem refresh token");
    const fresh = await refreshAccessToken(
      acc.refreshToken,
      process.env.GOOGLE_CLIENT_ID ?? "",
      process.env.GOOGLE_CLIENT_SECRET ?? "",
    );
    token = fresh.accessToken;
    await getDb().execute(
      sql`update account set "accessToken" = ${await writeToken(fresh.accessToken)}, "accessTokenExpiresAt" = ${fresh.expiresAt.toISOString()}, "updatedAt" = now() where id = ${acc.id}`,
    );
  }
  return token!;
}

/** Porta do Google Agenda da profissional. Null = Google não conectado. */
export async function calendarForProfessional(professionalId: string): Promise<CalendarPort | null> {
  const token = await googleAccessToken(professionalId);
  return token ? googleCalendar(token) : null;
}

/**
 * Versão para as Server Actions: nunca lança. A agenda Google é a da profissional do atendimento
 * (lida do próprio atendimento, não de quem pediu); sem Google ligado a ela, "skipped".
 */
export async function syncAppointmentSafe(tenantId: string, appointmentId: string): Promise<SyncResult> {
  try {
    const [row] = await withTenant(tenantId, (tx) =>
      tx
        .select({ professionalId: appointments.professionalId })
        .from(appointments)
        .where(eq(appointments.id, appointmentId)),
    );
    if (!row) return "skipped";
    const port = await calendarForProfessional(row.professionalId);
    return await withTenant(tenantId, (tx) => syncAppointment(tx, port, appointmentId));
  } catch (e) {
    console.error("google_sync_failed", { appointmentId, error: e instanceof Error ? e.message : String(e) });
    return e instanceof GoogleAuthError ? "auth" : "failed";
  }
}

export async function isGoogleConnected(professionalId: string): Promise<boolean> {
  const acc = await professionalGoogleAccount(professionalId);
  return !!acc && !!(acc.accessToken || acc.refreshToken);
}

/** Conectado E com a permissão da agenda aceita (usado pela entrada de primeiro acesso). */
export async function isGoogleCalendarConnected(professionalId: string): Promise<boolean> {
  const acc = await professionalGoogleAccount(professionalId);
  return !!acc && !!(acc.accessToken || acc.refreshToken) && hasCalendarScope(acc.scope);
}

/** Profissionais do salão com Google ligado (quem tem login com conta Google; a dona sem vínculo vale pela padrão). */
export async function connectedProfessionalIds(tenantId: string): Promise<string[]> {
  const rows = await getDb().execute<{ id: string }>(sql`
    select distinct coalesce(m.professional_id, (
      select p.id from professionals p where p.tenant_id = m.tenant_id order by p.position, p.created_at limit 1)) as id
    from memberships m join account a on a."userId" = m.user_id
    where m.tenant_id = ${tenantId} and a."providerId" = 'google'
      and (m.professional_id is not null or m.role = 'owner')`);
  return rows.map((r) => r.id).filter(Boolean);
}

/** Janela importada: um pouco do passado (histórico do mês) e ~6 meses à frente. */
const PAST_DAYS = 14;
const FUTURE_DAYS = 180;
/** Não bate no Google a cada tela: no máximo uma vez por intervalo, por estúdio. */
const MIN_INTERVAL_MS = 2 * 60_000;
const lastImport = new Map<string, number>();

/**
 * Traz os eventos que já existem no Google Agenda de cada profissional conectada para a agenda do app
 * (somente leitura), cada um no bloqueio da própria profissional.
 * Nunca lança: sem Google ou com falha, a agenda segue só com o que há no app.
 * A linha de status em Ajustes (`tenants.google_*`) continua uma só por salão: com várias profissionais
 * conectadas, guarda a última leitura.
 */
export async function importExternalEvents(tenantId: string, force = false): Promise<void> {
  const last = lastImport.get(tenantId) ?? 0;
  if (!force && Date.now() - last < MIN_INTERVAL_MS) return;
  lastImport.set(tenantId, Date.now());
  const day = 86_400_000;
  const from = new Date(Date.now() - PAST_DAYS * day);
  const to = new Date(Date.now() + FUTURE_DAYS * day);
  let ids: string[];
  try {
    ids = await connectedProfessionalIds(tenantId);
  } catch (e) {
    lastImport.delete(tenantId);
    console.error("google_import_failed", { error: e instanceof Error ? e.message : String(e) });
    return;
  }
  for (const professionalId of ids) {
    try {
      const token = await googleAccessToken(professionalId);
      if (!token) continue;
      await withTenant(tenantId, async (tx) => {
        const count = await importGoogleEvents(tx, tenantId, professionalId, googleCalendarReader(token), from, to);
        await tx
          .update(tenants)
          .set({ googleSyncedAt: new Date(), googleEventCount: count, googleSyncError: null })
          .where(eq(tenants.id, tenantId));
      });
    } catch (e) {
      lastImport.delete(tenantId); // tenta de novo na próxima tela
      console.error("google_import_failed", { error: e instanceof Error ? e.message : String(e) });
      // guarda só o tipo, para a linha de status em Ajustes
      const kind = e instanceof GoogleAuthError ? "reconnect" : "failed";
      await withTenant(tenantId, (tx) =>
        tx.update(tenants).set({ googleSyncError: kind }).where(eq(tenants.id, tenantId)),
      ).catch(() => undefined);
    }
  }
}

/** Revoga no Google o acesso de uma pessoa (excluir conta). Nunca lança: a exclusão segue mesmo sem rede. */
export async function revokeGoogleOfUser(userId: string): Promise<void> {
  const rows = await getDb().execute<{ refresh: string | null; access: string | null }>(sql`
    select "refreshToken" as refresh, "accessToken" as access from account
    where "userId" = ${userId} and "providerId" = 'google'`);
  for (const r of rows) {
    const token = (await readToken(r.refresh).catch(() => null)) ?? (await readToken(r.access).catch(() => null));
    if (token) await revokeToken(token).catch(() => undefined);
  }
}
