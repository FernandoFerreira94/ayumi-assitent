"use server";

import { professionals } from "@/db/schema";
import { PAYROLL_PERIODS, type PayrollPeriodKind } from "@/features/payroll/period";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { pauseOwnOffers } from "@/features/wallet/offer-actor";
import { canOwnOffers } from "@/features/wallet/offer-scope";
import { writableOrReadOnly } from "@/lib/writable";
import { syncAppointmentSafe } from "@/features/google/server";
import {
  activateProfessional,
  createInvite,
  createProfessional,
  deactivateProfessional,
  planMemberRole,
  revokeInvite,
  writePayout,
  writeTerms,
  updateProfessional,
} from "./core";
import {
  INVITE_COOKIE,
  INVITE_COOKIE_MAX_AGE,
  inviteMessage,
  inviteUrl,
  inviteWhatsappUrl,
  isInviteToken,
} from "./invite";
import { membersOf, membershipOf, writeMemberRole } from "./membership";
import { acceptInvite, createOwnStudio } from "./invite-accept";
import { requireSession } from "@/lib/session";
import { isEmailAllowed } from "@/lib/allowed-emails";
import { canAs } from "./permissions";
import { teamInvitePreview } from "./invite-server";
import { PAYOUT_METHODS, PIX_KEY_MAX, validatePayout } from "./payout";
import { normalizePixKey } from "@/features/wallet/pix-brcode";
import { BONDS, RENT_PERIODS, validateTerms, type Terms } from "./terms";
import { SERVICE_COLORS, type ServiceColor } from "@/features/services/catalog";
import { setSetupFlags } from "@/features/salon/features";

const nameSchema = z.object({ name: z.string().trim().min(2).max(60) });
const idSchema = z.string().uuid();

async function baseUrl() {
  if (process.env.BETTER_AUTH_URL) return process.env.BETTER_AUTH_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return `${h.get("x-forwarded-proto") ?? "https"}://${host}`;
}

/** Só quem gerencia a equipe (dona e gerente). Devolve o login ou null. */
async function manager() {
  const me = await writableOrReadOnly();
  if (!me.ok) return null;
  return canAs(me, "team.manage") ? me : null;
}

function refresh() {
  revalidatePath("/ajustes", "layout");
  revalidatePath("/equipe"); // saiu de baixo de /ajustes (segmento 2A)
  revalidatePath("/agenda");
  revalidatePath("/calendario");
}

export async function addProfessional(input: { name: string }): Promise<ActionResult<{ id: string }>> {
  const p = nameSchema.safeParse(input);
  if (!p.success) return fail("VALIDATION", "name");
  const me = await manager();
  if (!me) return fail("FORBIDDEN");
  try {
    const res = await withTenant(me.tenantId, (tx) => createProfessional(tx, me.tenantId, { name: p.data.name }));
    if (res.ok) refresh();
    return res;
  } catch {
    return fail("UNKNOWN");
  }
}

const colorKeys = Object.keys(SERVICE_COLORS) as [ServiceColor, ...ServiceColor[]];
const renameSchema = nameSchema.extend({ color: z.enum(colorKeys).nullable().optional() });

/** Nome e (opcional) cor da profissional na equipe. Sem `color`, a cor fica como estava. */
export async function renameProfessional(
  id: string,
  input: { name: string; color?: ServiceColor | null },
): Promise<ActionResult> {
  const p = renameSchema.safeParse(input);
  if (!p.success || !idSchema.safeParse(id).success) return fail("VALIDATION", String(p.error?.issues[0]?.path[0] ?? "name"));
  const me = await manager();
  if (!me) return fail("FORBIDDEN");
  try {
    const res = await withTenant(me.tenantId, (tx) => updateProfessional(tx, id, { name: p.data.name, color: p.data.color }));
    if (res.ok) refresh();
    return res;
  } catch {
    return fail("UNKNOWN");
  }
}

export async function reactivateProfessional(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("VALIDATION");
  const me = await manager();
  if (!me) return fail("FORBIDDEN");
  try {
    const res = await withTenant(me.tenantId, (tx) => activateProfessional(tx, me.tenantId, id));
    if (res.ok) refresh();
    return res;
  } catch {
    return fail("UNKNOWN");
  }
}

const planSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("cancel") }),
  z.object({ kind: z.literal("reassign"), toProfessionalId: z.string().uuid() }),
]);

/** Desativa. Com atendimentos futuros, o plano diz se passam para outra profissional ou são cancelados. */
export async function removeProfessional(
  id: string,
  plan: z.input<typeof planSchema> = { kind: "none" },
): Promise<ActionResult> {
  const pl = planSchema.safeParse(plan);
  if (!pl.success || !idSchema.safeParse(id).success) return fail("VALIDATION");
  const me = await manager();
  if (!me) return fail("FORBIDDEN");
  try {
    const res = await withTenant(me.tenantId, (tx) => deactivateProfessional(tx, id, pl.data, new Date()));
    if (!res.ok) return res;
    // Google: cada atendimento mexido atualiza (ou sai) na agenda da profissional dona dele; falha não desfaz
    for (const apptId of res.data.touched) await syncAppointmentSafe(me.tenantId, apptId);
    refresh();
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

const roleSchema = z.object({
  userId: z.string().min(1).max(200),
  role: z.enum(["admin", "professional", "reception"]),
  professionalId: z.string().uuid().optional(),
});

/**
 * Dona troca o papel de quem já entrou: profissional, gerente ou recepção (`team.terms`, só ela). O papel de dona não muda.
 * Voltar para profissional exige uma profissional livre: a que o login já tinha ou `professionalId`.
 * `memberships` não tem RLS (só o dono do banco lê): o filtro de salão vai na escrita; a profissional é conferida
 * dentro do salão (`withTenant`).
 */
export async function setMemberRole(
  userId: string,
  role: "admin" | "professional" | "reception",
  professionalId?: string,
): Promise<ActionResult> {
  const p = roleSchema.safeParse({ userId, role, professionalId });
  if (!p.success) return fail("VALIDATION");
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "team.terms")) return fail("FORBIDDEN");
  try {
    const members = await membersOf(me.tenantId);
    const plan = await withTenant(me.tenantId, (tx) =>
      planMemberRole(tx, members, p.data.userId, p.data.role, p.data.professionalId),
    );
    if (!plan.ok) return plan;
    if (!(await writeMemberRole(me.tenantId, p.data.userId, p.data.role, plan.data.professionalId)))
      return fail("NOT_FOUND");
    refresh();
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

const termsSchema = z.object({
  bond: z.enum(BONDS),
  commissionPct: z.number().nullable(),
  salaryCents: z.number().nullable(),
  salonPct: z.number().nullable(),
  rentCents: z.number().nullable(),
  rentPeriod: z.enum(RENT_PERIODS).nullable(),
  payoutTo: z.enum(["salon", "professional"]),
  canOwnOffers: z.boolean().nullable(),
});

/**
 * Vínculo, comissão e onde cai o dinheiro de uma profissional: só a dona (`team.terms`). O mês todo passa a ser
 * calculado pelo vínculo novo (sem histórico no v1). Onde cai o dinheiro vem do vínculo (`payoutToOf`).
 */
export async function saveTerms(professionalId: string, terms: Terms): Promise<ActionResult> {
  const p = termsSchema.safeParse(terms);
  if (!p.success || !idSchema.safeParse(professionalId).success)
    return fail("VALIDATION", String(p.error?.issues[0]?.path[0] ?? ""));
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "team.terms")) return fail("FORBIDDEN");
  const valid = validateTerms(p.data);
  if (!valid.ok) return valid;
  try {
    const res = await withTenant(me.tenantId, async (tx) => {
      const saved = await writeTerms(tx, professionalId, valid.data, new Date());
      // Chave desligada (na mão ou pelo vínculo novo): o que ela criou para si sai do ar
      if (saved.ok && !canOwnOffers(valid.data.bond, valid.data.canOwnOffers))
        await pauseOwnOffers(tx, professionalId);
      return saved;
    });
    if (res.ok) revalidatePath("/equipe");
    return res;
  } catch {
    return fail("UNKNOWN");
  }
}

/** "Pagar a cada" de uma profissional; null volta ao padrão do salão. Só a dona. */
export async function setProfessionalPeriod(professionalId: string, period: PayrollPeriodKind | null): Promise<ActionResult> {
  const p = z.object({ id: idSchema, period: z.enum(PAYROLL_PERIODS).nullable() }).safeParse({ id: professionalId, period });
  if (!p.success) return fail("VALIDATION", "period");
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "team.terms")) return fail("FORBIDDEN");
  try {
    const rows = await withTenant(me.tenantId, (tx) =>
      tx
        .update(professionals)
        .set({ payrollPeriod: p.data.period })
        .where(eq(professionals.id, p.data.id))
        .returning({ id: professionals.id }),
    );
    if (rows.length === 0) return fail("NOT_FOUND");
    revalidatePath("/equipe");
    revalidatePath("/pagamentos");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

const payoutSchema = z.object({
  method: z.enum(PAYOUT_METHODS),
  details: z.string().nullable(),
});

/**
 * "Como recebe": como a dona paga a profissional (Pix, dinheiro, transferência, outro) e o detalhe. Só a dona
 * (`payroll.manage`); a gerente nunca grava nem lê. O dado só volta para a própria profissional pelo fechamento.
 */
export async function savePayout(
  professionalId: string,
  input: { method: (typeof PAYOUT_METHODS)[number]; details: string | null },
): Promise<ActionResult> {
  const p = payoutSchema.safeParse(input);
  if (!p.success || !idSchema.safeParse(professionalId).success)
    return fail("VALIDATION", String(p.error?.issues[0]?.path[0] ?? "professionalId"));
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "payroll.manage")) return fail("FORBIDDEN");
  const valid = validatePayout(p.data);
  if (!valid.ok) return valid;
  try {
    const res = await withTenant(me.tenantId, (tx) => writePayout(tx, professionalId, valid.data));
    if (res.ok) revalidatePath("/equipe");
    return res;
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * "Seu Pix para o sinal": quem aluga grava a própria chave. A profissional vem do login, nunca do navegador, e só
 * vale para aluguel: nos outros vínculos "Como recebe" é a dona quem paga, e só ela muda.
 */
export async function saveMyPix(key: string): Promise<ActionResult> {
  const p = z.string().trim().max(PIX_KEY_MAX).safeParse(key);
  if (!p.success || !normalizePixKey(p.data)) return fail("VALIDATION", "details");
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const own = me.professionalId;
  if (!own || !canAs(me, "payroll.own", own)) return fail("FORBIDDEN");
  try {
    const res = await withTenant(me.tenantId, async (tx) => {
      const [pro] = await tx.select({ bond: professionals.bond }).from(professionals).where(eq(professionals.id, own));
      if (pro?.bond !== "rent") return fail("FORBIDDEN");
      return writePayout(tx, own, { method: "pix", details: p.data });
    });
    if (res.ok) {
      revalidatePath("/meus-numeros");
      revalidatePath("/equipe");
    }
    return res;
  } catch {
    return fail("UNKNOWN");
  }
}

/** "Fazer depois" no passo a passo da equipe: some do Painel e da Equipe. Só a dona. */
export async function dismissTeamSetup(): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.features")) return fail("FORBIDDEN");
  try {
    await withTenant(me.tenantId, (tx) => setSetupFlags(tx, { teamSetupDismissedAt: new Date() }));
    revalidatePath("/agenda");
    revalidatePath("/equipe");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

export type InviteLink = { url: string; whatsappUrl: string; message: string; expiresAt: string };

const inviteSchema = z.discriminatedUnion("role", [
  z.object({ role: z.literal("professional"), professionalId: z.string().uuid() }),
  z.object({ role: z.literal("admin"), professionalId: z.string().uuid().optional() }),
  z.object({ role: z.literal("reception"), professionalId: z.string().uuid().optional() }),
]);

/** Gera o link de convite (vale 7 dias). O link só aparece agora: o banco guarda só o hash. */
export async function inviteMember(
  input: z.input<typeof inviteSchema>,
  personName?: string,
): Promise<ActionResult<InviteLink>> {
  const p = inviteSchema.safeParse(input);
  if (!p.success) return fail("VALIDATION");
  const me = await manager();
  // Convidar gerente é coisa da dona
  if (!me || (p.data.role === "admin" && me.role !== "owner")) return fail("FORBIDDEN");
  try {
    const now = new Date();
    const members = await membersOf(me.tenantId);
    const target = p.data;
    const hasLogin = !!target.professionalId && members.some((m) => m.professionalId === target.professionalId);
    const res = await withTenant(me.tenantId, (tx) =>
      createInvite(tx, me.tenantId, me.userId, p.data, hasLogin, now),
    );
    if (!res.ok) return res;
    const salon = (await salonName(me.tenantId)) ?? "estabelecimento";
    const url = inviteUrl(await baseUrl(), res.data.token);
    const message = inviteMessage(url, salon, personName);
    revalidatePath("/equipe");
    return ok({ url, message, whatsappUrl: inviteWhatsappUrl(message), expiresAt: res.data.expiresAt.toISOString() });
  } catch {
    return fail("UNKNOWN");
  }
}

export async function cancelInvite(id: string): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("VALIDATION");
  const me = await manager();
  if (!me) return fail("FORBIDDEN");
  try {
    const res = await withTenant(me.tenantId, (tx) => revokeInvite(tx, id));
    if (res.ok) revalidatePath("/equipe");
    return res;
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * Página pública do convite: guarda o token num cookie httpOnly de 1 hora para o cadastro com o Google ler.
 * Convite que não vale (inexistente, expirado, usado) nem chega ao Google.
 */
export async function startInvite(token: string): Promise<ActionResult> {
  if (!isInviteToken(token)) return fail("INVITE_INVALID");
  const prev = await teamInvitePreview(token);
  if (!prev) return fail("INVITE_INVALID");
  if (prev.state === "expired") return fail("INVITE_EXPIRED");
  if (prev.state === "used") return fail("INVITE_USED");
  (await cookies()).set(INVITE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: INVITE_COOKIE_MAX_AGE,
  });
  return ok();
}

async function salonName(tenantId: string): Promise<string | null> {
  const [t] = await getDb().select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId));
  return t?.name ?? null;
}

/**
 * "Entrar na equipe": a pessoa logada confirma o convite. Tudo é conferido de novo no banco (existe, não usado,
 * não expirado, e-mail igual se o convite tem e-mail, conta sem salão). O cookie do convite sai, aceitando ou não.
 */
export async function confirmInvite(token: string): Promise<ActionResult> {
  const session = await requireSession();
  const r = await acceptInvite(token, session.user.id);
  (await cookies()).delete(INVITE_COOKIE);
  if (!r.ok) return fail(r.code);
  revalidatePath("/", "layout");
  return ok();
}

/**
 * "Agora não": tira o cookie do convite. Conta nova que só existia à espera do convite (sem salão) ganha o próprio
 * estúdio, como no cadastro comum, se o e-mail pode usar o app; senão sai (a conta é desfeita).
 */
export async function declineInvite(): Promise<ActionResult<{ to: string }>> {
  const session = await requireSession();
  (await cookies()).delete(INVITE_COOKIE);
  if (await membershipOf(session.user.id)) return ok({ to: "/agenda" });
  if (isEmailAllowed(session.user.email)) {
    await createOwnStudio({ id: session.user.id, name: session.user.name });
    return ok({ to: "/entrar" });
  }
  await getDb().execute(sql`delete from "user" where id = ${session.user.id}`);
  return ok({ to: "/login?sessao=invalida" });
}
