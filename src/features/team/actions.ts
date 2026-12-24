"use server";

import { PAYROLL_PERIODS, type PayrollPeriodKind } from "@/features/payroll/period";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, withTenant, type Tx } from "@/db/client";
import { staffAuthor } from "@/db/author";
import { professionals, teamInvites, tenants } from "@/db/schema";
import { notifyInviteJoined } from "./invite-joined";
import { getHours, saveHours } from "@/features/hours/core";
import type { Delivery } from "@/features/messaging/delivery-state";
import { todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/errors";
import { pauseOwnOffers } from "@/features/wallet/offer-actor";
import { canOwnOffers } from "@/features/wallet/offer-scope";
import { writableOrReadOnly } from "@/lib/writable";
import { syncAppointmentSafe } from "@/features/google/server";
import {
  activateProfessional,
  createInvite,
  createProfessional,
  deactivateProfessional,
  phoneTaken,
  planMemberRole,
  revokeInvite,
  writePayout,
  writeProfile,
  writeTerms,
  updateProfessional,
} from "./core";
import { sendEmail } from "@/lib/email";
import { isSalonPhone, sendInviteWhatsapp } from "./invite-send";
import { decodePhoto } from "./photo";
import { defaultProfessionalId } from "./professional";
import { mobileE164, setupModeOf, validateProfile, type Profile, type ProfileInput } from "./profile";
import {
  INVITE_COOKIE,
  INVITE_COOKIE_MAX_AGE,
  inviteEmail,
  inviteErrorCode,
  inviteMessage,
  maskEmail,
  type InviteChannel,
  inviteUrl,
  inviteWhatsappUrl,
  isInviteCode,
  isInviteToken,
} from "./invite";
import { membersOf, membershipOf, writeMemberRole } from "./membership";
import { acceptInvite, createOwnStudio } from "./invite-accept";
import { issueInviteCode, verifyInviteCode } from "./invite-code";
import { requireSession } from "@/lib/session";
import { isEmailAllowed } from "@/lib/allowed-emails";
import { canAs, ownAgendaId } from "./permissions";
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
    const res = await withTenant(me.tenantId, (tx) => deactivateProfessional(tx, id, pl.data, new Date()), staffAuthor(me));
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
  if (prev.state === "locked") return fail("INVITE_LOCKED");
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

/** Pede o código do convite (botão da tela "Confirma que é você"). Só conta logada: corta abuso de envio. */
export async function requestInviteCode(token: string): Promise<ActionResult<{ sentTo: string[] }>> {
  await requireSession();
  return issueInviteCode(token);
}

/** Erros em que a pessoa pode tentar de novo com o mesmo convite: o cookie fica. */
const RETRY_CODES: ErrorCode[] = ["INVITE_CODE_WRONG", "INVITE_CODE_EXPIRED", "INVITE_CODE_REQUIRED"];

/**
 * "Entrar na equipe": a pessoa logada confirma o convite. Convite com canal exige o código de 6 dígitos, conferido
 * por esta conta antes de aceitar. Tudo é conferido de novo no banco (existe, não usado, não expirado, não travado,
 * e-mail igual se o convite tem e-mail, conta sem salão). O cookie do convite sai, aceitando ou com erro final;
 * com código errado ou vencido a pessoa tenta de novo.
 */
export async function confirmInvite(token: string, code?: string): Promise<ActionResult> {
  const session = await requireSession();
  const prev = await teamInvitePreview(token);
  let res: ActionResult = prev ? ok() : fail("INVITE_INVALID");
  const stateErr = prev ? inviteErrorCode(prev.state) : null;
  if (stateErr) res = fail(stateErr);
  else if (prev?.channel) {
    res = isInviteCode(code ?? "") ? await verifyInviteCode(token, code!, session.user.id) : fail("INVITE_CODE_REQUIRED");
  }
  if (res.ok) {
    const r = await acceptInvite(token, session.user.id);
    if (!r.ok) res = fail(r.code);
    else {
      const name = prev?.professionalName ?? (prev?.role === "reception" ? "Recepção" : "Gerente");
      await notifyInviteJoined(r.tenantId, name, session.user.id);
    }
  }
  if (!res.ok && RETRY_CODES.includes(res.code)) return res;
  (await cookies()).delete(INVITE_COOKIE);
  if (!res.ok) return res;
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

/* ───────────── cadastro completo + convite automático ───────────── */

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const daySchema = z
  .object({ opens: HHMM, closes: HHMM, breakStart: HHMM.nullable().optional(), breakEnd: HHMM.nullable().optional() })
  .refine((d) => d.closes > d.opens)
  .nullable();
const fullSchema = z.object({
  name: z.string(),
  fullName: z.string(),
  birthDate: z.string(),
  instagram: z.string().max(200).nullable(),
  phone: z.string().max(40),
  email: z.string().max(300),
  profession: z.string(),
  bond: z.enum(BONDS),
  hours: z.array(daySchema).length(7).optional(),
  channel: z.enum(["whatsapp", "email", "both"]).default("whatsapp"),
  /** data URL já reduzida no navegador (`PhotoPicker`) */
  photo: z.string().max(300_000).optional(),
});

export type AddProfessionalInput = ProfileInput & {
  photo?: string;
  hours?: z.infer<typeof daySchema>[];
  channel?: InviteChannel;
};

export type InviteSendResult = {
  inviteId: string;
  status: "sent" | "failed";
  code: ErrorCode | null;
  url: string;
  whatsappUrl: string;
  message: string;
  channel: InviteChannel;
  /** E-mail do convite (`masked` já sai mascarado: o cliente nunca recebe o endereço inteiro) */
  email: { status: "sent" | "failed"; masked: string } | null;
};

type Invited = { id: string; token: string };
type Person = { name: string; phoneE164: string; email: string | null; profession: string | null };

/** Envia o convite já criado pelos canais escolhidos (fora da transação: o envio não segura o banco). */
async function deliverInvite(
  tenantId: string,
  invite: Invited,
  person: Person,
  channel: InviteChannel,
): Promise<InviteSendResult> {
  const url = inviteUrl(await baseUrl(), invite.token);
  const salon = (await salonName(tenantId)) ?? "estabelecimento";
  const message = inviteMessage(url, salon, person.name, { profession: person.profession, email: person.email });
  const wantWa = channel !== "email";
  const wantMail = channel !== "whatsapp" && !!person.email;
  const [wa, mailSent] = await Promise.all([
    wantWa ? sendInviteWhatsapp(tenantId, invite.id, person.phoneE164, message) : null,
    wantMail
      ? sendEmail({ to: person.email!, ...inviteEmail({ link: url, salon, name: person.name, profession: person.profession }) }).catch(
          () => false,
        )
      : null,
  ]);
  const email = wantMail ? { status: mailSent ? ("sent" as const) : ("failed" as const), masked: maskEmail(person.email!) } : null;
  // Só e-mail: a entrega é a do e-mail (no WhatsApp quem grava é o envio)
  if (!wa && email)
    await withTenant(tenantId, (tx) =>
      tx.update(teamInvites).set({ delivery: email.status, deliveryAt: new Date() }).where(eq(teamInvites.id, invite.id)),
    ).catch(() => undefined);
  revalidatePath("/equipe");
  return {
    inviteId: invite.id,
    status: wa ? wa.status : (email?.status ?? "failed"),
    code: wa ? wa.code : email?.status === "sent" ? null : "UNKNOWN",
    url,
    message,
    whatsappUrl: inviteWhatsappUrl(message, person.phoneE164),
    channel,
    email,
  };
}

/**
 * Cadastra o profissional completo e manda o convite pelo WhatsApp do salão. CLT segue os horários do salão (os de
 * `hours` ou os da profissional padrão); parceria e aluguel montam os próprios no primeiro acesso.
 */
export async function addProfessionalFull(
  input: AddProfessionalInput,
): Promise<ActionResult<{ id: string; invite: InviteSendResult }>> {
  const p = fullSchema.safeParse(input);
  if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? ""));
  const me = await manager();
  if (!me) return fail("FORBIDDEN");
  const valid = validateProfile(p.data, todayStr());
  if (!valid.ok) return valid;
  const profile: Profile = valid.data;
  const photo = p.data.photo ? decodePhoto(p.data.photo) : null;
  if (photo && !photo.ok) return photo;
  const { tenantId, userId } = me;
  try {
    if (await isSalonPhone(tenantId, profile.phoneE164)) return fail("PHONE_IS_SALON", "phone");
    const res = await withTenant(tenantId, async (tx): Promise<ActionResult<{ id: string; invite: Invited }>> => {
      if (await phoneTaken(tx, profile.phoneE164)) return fail("PHONE_IN_TEAM", "phone");
      // Lidos antes de criar o novo, para nunca copiar dele mesmo
      const week =
        setupModeOf(profile.bond) === "salon"
          ? (p.data.hours ?? (await getHours(tx, await defaultProfessionalId(tx, tenantId))))
          : null;
      const created = await createProfessional(tx, tenantId, { name: profile.name });
      if (!created.ok) return created;
      const { id } = created.data;
      // Daqui em diante, falha lança para desfazer o profissional recém-criado
      const written = await writeProfile(tx, id, profile);
      if (!written.ok) throw new Error(written.code);
      if (week) await saveHours(tx, tenantId, week, id);
      if (photo?.ok) await savePhoto(tx, id, photo.data);
      const target = { role: "professional" as const, professionalId: id };
      const invite = await createInvite(tx, tenantId, userId, target, false, new Date(), {
        email: profile.email,
        phoneE164: profile.phoneE164,
        channel: p.data.channel,
      });
      if (!invite.ok) throw new Error(invite.code);
      return ok({ id, invite: invite.data });
    });
    if (!res.ok) return res;
    refresh();
    return ok({ id: res.data.id, invite: await deliverInvite(tenantId, res.data.invite, profile, p.data.channel) });
  } catch {
    return fail("UNKNOWN");
  }
}

/** Manda um convite novo (o anterior deixa de valer). Com `phone`, corrige o WhatsApp antes de enviar. */
export async function resendInvite(
  professionalId: string,
  phone?: string,
  channel?: InviteChannel,
): Promise<ActionResult<InviteSendResult>> {
  if (!idSchema.safeParse(professionalId).success) return fail("VALIDATION");
  if (channel !== undefined && !["whatsapp", "email", "both"].includes(channel)) return fail("VALIDATION", "channel");
  const me = await manager();
  if (!me) return fail("FORBIDDEN");
  const fixed = phone === undefined ? null : mobileE164(phone);
  if (phone !== undefined && !fixed) return fail("VALIDATION", "phone");
  const { tenantId, userId } = me;
  try {
    if (fixed && (await isSalonPhone(tenantId, fixed))) return fail("PHONE_IS_SALON", "phone");
    const members = await membersOf(tenantId);
    const hasLogin = members.some((m) => m.professionalId === professionalId);
    const res = await withTenant(tenantId, async (tx): Promise<ActionResult<{ invite: Invited; person: Person; channel: InviteChannel }>> => {
      const [pro] = await tx
        .select({
          name: professionals.displayName,
          phoneE164: professionals.phoneE164,
          email: professionals.email,
          profession: professionals.profession,
        })
        .from(professionals)
        .where(eq(professionals.id, professionalId));
      if (!pro) return fail("NOT_FOUND");
      const phoneE164 = fixed ?? pro.phoneE164;
      if (!phoneE164) return fail("VALIDATION", "phone");
      if (fixed && (await phoneTaken(tx, fixed, professionalId))) return fail("PHONE_IN_TEAM", "phone");
      // O convite anterior é apagado ao criar o novo: o canal dele é lido antes
      const [previous] = await tx
        .select({ channel: teamInvites.channel })
        .from(teamInvites)
        .where(and(eq(teamInvites.professionalId, professionalId), isNull(teamInvites.usedAt)))
        .orderBy(desc(teamInvites.createdAt))
        .limit(1);
      const chosen: InviteChannel = channel ?? previous?.channel ?? "whatsapp";
      if (chosen !== "whatsapp" && !pro.email) return fail("VALIDATION", "email");
      const target = { role: "professional" as const, professionalId };
      const invite = await createInvite(tx, tenantId, userId, target, hasLogin, new Date(), {
        email: pro.email,
        phoneE164,
        channel: chosen,
      });
      if (!invite.ok) return invite;
      if (fixed) await tx.update(professionals).set({ phoneE164: fixed }).where(eq(professionals.id, professionalId));
      return ok({ invite: invite.data, person: { ...pro, phoneE164 }, channel: chosen });
    });
    if (!res.ok) return res;
    return ok(await deliverInvite(tenantId, res.data.invite, res.data.person, res.data.channel));
  } catch {
    return fail("UNKNOWN");
  }
}

/** Situação da entrega do convite (a folha consulta por alguns segundos depois de enviar). */
export async function inviteDelivery(inviteId: string): Promise<ActionResult<{ delivery: Delivery | null }>> {
  if (!idSchema.safeParse(inviteId).success) return fail("VALIDATION");
  const me = await manager();
  if (!me) return fail("FORBIDDEN");
  try {
    const [row] = await withTenant(me.tenantId, (tx) =>
      tx.select({ delivery: teamInvites.delivery }).from(teamInvites).where(eq(teamInvites.id, inviteId)),
    );
    return row ? ok({ delivery: row.delivery }) : fail("NOT_FOUND");
  } catch {
    return fail("UNKNOWN");
  }
}

const savePhoto = (tx: Tx, professionalId: string, photo: Buffer | null) =>
  tx
    .update(professionals)
    .set({ photo, photoUpdatedAt: photo ? new Date() : null })
    .where(eq(professionals.id, professionalId))
    .returning({ id: professionals.id });

/** Troca ou tira a foto: quem gerencia a equipe, ou o próprio profissional. */
export async function setProfessionalPhoto(id: string, dataUrl: string | null): Promise<ActionResult> {
  if (!idSchema.safeParse(id).success) return fail("VALIDATION");
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "team.manage") && ownAgendaId(me) !== id) return fail("FORBIDDEN");
  const photo = dataUrl === null ? null : decodePhoto(dataUrl);
  if (photo && !photo.ok) return photo;
  try {
    const rows = await withTenant(me.tenantId, (tx) => savePhoto(tx, id, photo?.data ?? null));
    if (!rows.length) return fail("NOT_FOUND");
    refresh();
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}
