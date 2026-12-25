"use server";

import { and, eq, isNull, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getDb, withTenant } from "@/db/client";
import { blocks } from "@/db/schema";
import { z } from "zod";
import { passwordChangedEmail } from "@/features/auth/emails";
import { auth } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { PASSWORD_MAX, PASSWORD_MIN, isStrongPassword } from "@/lib/password";
import { requireTenant } from "@/lib/tenant";
import { mayEditAppointments } from "@/features/team/guard";
import { canAs } from "@/features/team/permissions";
import { writableOrReadOnly } from "@/lib/writable";
import { forgetGoogleLinks } from "@/features/contacts/google-sync";
import { revokeToken } from "./calendar";
import { calendarProfessionalId } from "@/features/team/professional-server";
import { professionalGoogleAccountRaw, syncAppointmentSafe } from "./server";
import { readToken } from "./token-crypto";

/**
 * Desliga o Google Agenda da profissional do login (owner/admin sem profissional ligada: a padrão do salão):
 * apaga o vínculo (e os tokens) da conta Google do login ligado a ela e os eventos do Google trazidos como
 * horário ocupado na agenda dela (e os antigos, de antes da equipe, sem profissional).
 * Não apaga se for a única forma de entrar no app (a conta ficaria sem acesso).
 */
export async function disconnectGoogle(): Promise<ActionResult<{ onlyLogin?: boolean }>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  try {
    const professionalId = await calendarProfessionalId(me);
    if (!canAs(me, "calendar.own", professionalId)) return fail("FORBIDDEN");
    const acc = await professionalGoogleAccountRaw(professionalId);
    if (!acc) return ok();
    const [{ others }] = await getDb().execute<{ others: number }>(
      sql`select count(*)::int as others from account o where o."userId" = ${acc.userId} and o.id <> ${acc.id}`,
    );
    if (others === 0) return fail("VALIDATION", "google");
    // Revoga no Google antes de apagar (revogar o refresh derruba o acesso todo); falha não impede desligar
    const token =
      (await readToken(acc.refreshToken).catch(() => null)) ?? (await readToken(acc.accessToken).catch(() => null));
    if (token) await revokeToken(token).catch(() => undefined);
    await getDb().execute(sql`delete from account where id = ${acc.id}`);
    // O vínculo cliente-contato é do salão (não tem profissional): só some quando não resta nenhuma conta Google nele
    const [{ remaining }] = await getDb().execute<{ remaining: number }>(
      sql`select count(*)::int as remaining from account a join memberships m on m.user_id = a."userId"
          where a."providerId" = 'google' and m.tenant_id = ${tenantId}`,
    );
    const otherGoogleLeft = remaining > 0;
    // Uso Limitado do Google: os eventos trazidos como horário ocupado saem junto (política de privacidade, seção 5)
    // e o vínculo das clientes com os contatos do Google (nome e telefone que a cliente tem no Bubbly ficam)
    await withTenant(tenantId, async (tx) => {
      await tx
        .delete(blocks)
        .where(
          and(
            eq(blocks.tenantId, tenantId),
            eq(blocks.source, "google"),
            or(eq(blocks.professionalId, professionalId), isNull(blocks.professionalId)),
          ),
        );
      if (!otherGoogleLeft) await forgetGoogleLinks(tx);
    });
    revalidatePath("/ajustes", "layout");
    return ok();
  } catch (e) {
    console.error("google_disconnect_failed", { error: e instanceof Error ? e.message : String(e) });
    return fail("UNKNOWN");
  }
}

const passwordSchema = z
  .object({ password: z.string().min(PASSWORD_MIN).max(PASSWORD_MAX).refine(isStrongPassword), confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"] });

/**
 * Cria a senha de quem só entra pelo Google (Better Auth `setPassword`: vincula a conta "credential"
 * ao usuário logado). Depois disso dá para desconectar o Google e entrar com e-mail + senha.
 * Senha já existente conta como sucesso: o objetivo (ter outra entrada) já está cumprido.
 */
export async function createPassword(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  await requireTenant();
  const p = passwordSchema.safeParse({ password: fd.get("password"), confirm: fd.get("confirm") });
  if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? "password"));
  try {
    await auth.api.setPassword({ body: { newPassword: p.data.password }, headers: await headers() });
  } catch (e) {
    const code = (e as { body?: { code?: string } })?.body?.code ?? "";
    if (code === "PASSWORD_ALREADY_SET") return ok();
    if (code.startsWith("PASSWORD_TOO")) return fail("VALIDATION", "password");
    console.error("set_password_failed", { code, error: e instanceof Error ? e.message : String(e) });
    return fail("UNKNOWN");
  }
  await notifyPasswordCreated();
  return ok();
}

/** Aviso de segurança por e-mail; a senha já foi criada, então falha aqui não vira erro na tela. */
async function notifyPasswordCreated() {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return;
    void sendEmail(passwordChangedEmail(session.user.email, session.user.name, "created")).catch(() => undefined);
  } catch (e) {
    console.error("password_notice_failed", { error: e instanceof Error ? e.message : String(e) });
  }
}

/** Tenta de novo mandar um agendamento para o Google. */
export async function retrySync(id: string): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  const p = z.string().uuid().safeParse(id);
  if (!p.success) return fail("VALIDATION");
  if (!(await withTenant(tenantId, (tx) => mayEditAppointments(tx, me, [p.data])))) return fail("FORBIDDEN");
  const r = await syncAppointmentSafe(tenantId, p.data);
  if (r === "auth") return fail("GOOGLE_EXPIRED");
  if (r === "failed") return fail("NETWORK");
  revalidatePath("/pendencias");
  revalidatePath("/agenda");
  revalidatePath("/calendario");
  return ok();
}
