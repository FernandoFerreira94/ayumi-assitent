import { and, asc, count, eq, gt, gte, inArray, isNotNull, isNull, max, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, professionals, teamInvites, tenants } from "@/db/schema";
import { releaseOffersOf } from "@/features/wallet/offer-actor";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { hashInviteToken, inviteExpiresAt, newInviteToken } from "./invite";
import type { Payout } from "./payout";
import type { Role } from "./permissions";
import type { Profile } from "./profile";
import type { Terms } from "./terms";

/** Atendimentos que ainda ocupam a agenda (cancelado, feito e falta já são histórico). */
const OPEN_STATUSES = ["pending_confirmation", "confirmed", "reschedule_requested"] as const;

export type ProfessionalInput = { name: string; color?: string | null };

/**
 * PONTO DE LIGAÇÃO DO LIMITE DE ASSENTOS (task B7): criar ou reativar profissional passa por aqui.
 * Quando existir `entitlements.maxProfessionals` (com o trial permitindo o máximo do plano escolhido), a B7
 * conta as profissionais ativas do salão e devolve um erro de limite ao passar do máximo.
 * Até lá não há cobrança, então não há limite.
 * A assinatura (tx, tenantId) fica no tipo para a B7 só preencher o corpo; sem parâmetros sem uso no corpo.
 */
export const assertSeatAvailable: (tx: Tx, tenantId: string) => Promise<ActionResult> = async () => ok();

/**
 * O salão vira Empresa sozinho ao ter a 2ª profissional ativa (§11b, sem trava até a cobrança). Só sobe: desativar
 * não volta para Individual.
 */
async function upgradePlanIfTeam(tx: Tx, tenantId: string) {
  await tx
    .update(tenants)
    .set({ plan: "empresa" })
    .where(
      and(
        eq(tenants.id, tenantId),
        eq(tenants.plan, "individual"),
        sql`(select count(*) from ${professionals} where ${professionals.active}) >= 2`,
      ),
    );
}

export async function listProfessionals(tx: Tx) {
  return tx
    .select({
      id: professionals.id,
      name: professionals.displayName,
      color: professionals.color,
      active: professionals.active,
      position: professionals.position,
      payrollPeriod: professionals.payrollPeriod,
      phone: professionals.phoneE164,
      photoUpdatedAt: professionals.photoUpdatedAt,
    })
    .from(professionals)
    .orderBy(asc(professionals.position), asc(professionals.createdAt));
}

/** Vínculo salvo de cada profissional (folha da equipe; só a dona recebe). */
export async function listTerms(tx: Tx): Promise<Map<string, Terms>> {
  const rows = await tx
    .select({
      id: professionals.id,
      bond: professionals.bond,
      commissionPct: professionals.commissionPct,
      salaryCents: professionals.salaryCents,
      salonPct: professionals.salonPct,
      rentCents: professionals.rentCents,
      rentPeriod: professionals.rentPeriod,
      payoutTo: professionals.payoutTo,
      canOwnOffers: professionals.canOwnOffers,
    })
    .from(professionals);
  return new Map(
    rows.map((r) => [
      r.id,
      {
        bond: r.bond,
        commissionPct: r.commissionPct,
        salaryCents: r.salaryCents,
        salonPct: r.salonPct,
        rentCents: r.rentCents,
        rentPeriod: r.rentPeriod,
        payoutTo: r.payoutTo,
        canOwnOffers: r.canOwnOffers,
      } satisfies Terms,
    ]),
  );
}

async function nameTaken(tx: Tx, name: string, exceptId?: string) {
  const rows = await tx.select({ id: professionals.id, name: professionals.displayName }).from(professionals);
  const wanted = name.trim().toLocaleLowerCase("pt-BR");
  return rows.some((r) => r.id !== exceptId && r.name.trim().toLocaleLowerCase("pt-BR") === wanted);
}

export async function createProfessional(
  tx: Tx,
  tenantId: string,
  input: ProfessionalInput,
): Promise<ActionResult<{ id: string }>> {
  const seat = await assertSeatAvailable(tx, tenantId);
  if (!seat.ok) return seat;
  if (await nameTaken(tx, input.name)) return fail("NAME_TAKEN", "name");
  const [top] = await tx.select({ top: max(professionals.position) }).from(professionals);
  const [row] = await tx
    .insert(professionals)
    .values({ tenantId, displayName: input.name.trim(), color: input.color ?? null, position: (top?.top ?? -1) + 1 })
    .returning({ id: professionals.id });
  await upgradePlanIfTeam(tx, tenantId);
  return ok({ id: row!.id });
}

export async function updateProfessional(tx: Tx, id: string, input: ProfessionalInput): Promise<ActionResult> {
  if (await nameTaken(tx, input.name, id)) return fail("NAME_TAKEN", "name");
  const rows = await tx
    .update(professionals)
    // Sem `color` no pedido, a cor fica como estava
    .set({ displayName: input.name.trim(), ...(input.color !== undefined ? { color: input.color } : {}) })
    .where(eq(professionals.id, id))
    .returning({ id: professionals.id });
  return rows.length ? ok() : fail("NOT_FOUND");
}

export async function activateProfessional(tx: Tx, tenantId: string, id: string): Promise<ActionResult> {
  const [p] = await tx.select({ active: professionals.active }).from(professionals).where(eq(professionals.id, id));
  if (!p) return fail("NOT_FOUND");
  if (p.active) return ok();
  const seat = await assertSeatAvailable(tx, tenantId);
  if (!seat.ok) return seat;
  await tx.update(professionals).set({ active: true }).where(eq(professionals.id, id));
  await upgradePlanIfTeam(tx, tenantId);
  return ok();
}

const futureOpen = (professionalId: string, now: Date) =>
  and(
    eq(appointments.professionalId, professionalId),
    gte(appointments.startsAt, now),
    inArray(appointments.status, [...OPEN_STATUSES]),
  );

export async function countFutureAppointments(tx: Tx, professionalId: string, now: Date): Promise<number> {
  const [r] = await tx.select({ n: count() }).from(appointments).where(futureOpen(professionalId, now));
  return r?.n ?? 0;
}

export type DeactivatePlan = { kind: "none" } | { kind: "reassign"; toProfessionalId: string } | { kind: "cancel" };

function pgCode(e: unknown): string | undefined {
  const x = e as { code?: string; cause?: { code?: string } };
  return x.cause?.code ?? x.code;
}

/**
 * Desativa a profissional. Atendimentos futuros em aberto exigem um destino: passar para outra profissional
 * (ativa) ou cancelar. O histórico (feitos, cancelados, passados) fica como está. Devolve os ids mexidos para
 * quem chama avisar o Google.
 */
export async function deactivateProfessional(
  tx: Tx,
  id: string,
  plan: DeactivatePlan,
  now: Date,
): Promise<ActionResult<{ touched: string[] }>> {
  const [p] = await tx.select({ active: professionals.active }).from(professionals).where(eq(professionals.id, id));
  if (!p) return fail("NOT_FOUND");
  if (!p.active) return ok({ touched: [] });
  const [actives] = await tx.select({ n: count() }).from(professionals).where(eq(professionals.active, true));
  if ((actives?.n ?? 0) <= 1) return fail("LAST_PROFESSIONAL");

  const future = await tx.select({ id: appointments.id }).from(appointments).where(futureOpen(id, now));
  const ids = future.map((a) => a.id);
  if (ids.length > 0 && plan.kind === "none") return fail("HAS_FUTURE_APPOINTMENTS");

  if (ids.length > 0 && plan.kind === "reassign") {
    if (plan.toProfessionalId === id) return fail("VALIDATION", "toProfessionalId");
    const [target] = await tx
      .select({ active: professionals.active })
      .from(professionals)
      .where(eq(professionals.id, plan.toProfessionalId));
    if (!target?.active) return fail("VALIDATION", "toProfessionalId");
    try {
      // Savepoint: se o horário já estiver ocupado para a outra, nada muda e a transação segue viva
      await tx.transaction((sp) =>
        sp.update(appointments).set({ professionalId: plan.toProfessionalId }).where(inArray(appointments.id, ids)),
      );
    } catch (e) {
      if (pgCode(e) === "23P01") return fail("SLOT_TAKEN", "toProfessionalId");
      throw e;
    }
  } else if (ids.length > 0 && plan.kind === "cancel") {
    await tx.update(appointments).set({ status: "cancelled" }).where(inArray(appointments.id, ids));
  }
  await tx.update(professionals).set({ active: false }).where(eq(professionals.id, id));
  await releaseOffersOf(tx, id, ids.length > 0 && plan.kind === "reassign" ? plan.toProfessionalId : null);
  return ok({ touched: ids });
}

/* ───────────── papel de quem já entrou ───────────── */

type Member = { userId: string; role: Role; professionalId: string | null };

/**
 * Regra da troca de papel (só gerente ↔ profissional; o papel de dona não muda). Devolve a profissional que o
 * login fica ligado. Gerente mantém a que tinha (ou null). Profissional precisa de uma profissional ativa do
 * salão (a que já tinha ou `wanted`) que nenhum outro login use.
 */
export async function planMemberRole(
  tx: Tx,
  members: Member[],
  userId: string,
  role: Exclude<Role, "owner">,
  wanted?: string,
): Promise<ActionResult<{ professionalId: string | null }>> {
  const target = members.find((m) => m.userId === userId);
  if (!target) return fail("NOT_FOUND");
  if (target.role === "owner") return fail("FORBIDDEN");
  // Gerente e recepção mantêm a agenda que já tinham ("também atende")
  if (role !== "professional") return ok({ professionalId: target.professionalId });
  const pid = wanted ?? target.professionalId;
  if (!pid) return fail("VALIDATION", "professionalId");
  if (members.some((m) => m.userId !== userId && m.professionalId === pid)) return fail("VALIDATION", "professionalId");
  const [p] = await tx.select({ active: professionals.active }).from(professionals).where(eq(professionals.id, pid));
  if (!p?.active) return fail("VALIDATION", "professionalId");
  return ok({ professionalId: pid });
}

/* ───────────── cadastro completo ───────────── */

/** O número já é de outro profissional ativo do salão? */
export async function phoneTaken(tx: Tx, phoneE164: string, exceptId?: string): Promise<boolean> {
  const rows = await tx
    .select({ id: professionals.id })
    .from(professionals)
    .where(and(eq(professionals.phoneE164, phoneE164), eq(professionals.active, true)));
  return rows.some((r) => r.id !== exceptId);
}

/**
 * Grava o perfil já validado (`profile.validateProfile`). Só o vínculo (`bond`) sem marcar `termsSavedAt`: comissão e
 * pagamento continuam pendentes de a dona definir.
 */
export async function writeProfile(tx: Tx, professionalId: string, p: Profile): Promise<ActionResult> {
  if (await phoneTaken(tx, p.phoneE164, professionalId)) return fail("PHONE_IN_TEAM", "phone");
  const rows = await tx
    .update(professionals)
    .set({
      fullName: p.fullName,
      birthDate: p.birthDate,
      instagram: p.instagram,
      phoneE164: p.phoneE164,
      email: p.email,
      profession: p.profession,
      bond: p.bond,
    })
    .where(eq(professionals.id, professionalId))
    .returning({ id: professionals.id });
  return rows.length ? ok() : fail("NOT_FOUND");
}

/** Ainda falta o primeiro acesso (/boas-vindas)? Quem já tinha login antes da 0143 foi marcado na migration. */
export async function needsSetup(tx: Tx, professionalId: string): Promise<boolean> {
  const [p] = await tx
    .select({ done: professionals.setupDoneAt })
    .from(professionals)
    .where(eq(professionals.id, professionalId));
  return !!p && p.done === null;
}

/* ───────────── vínculo ───────────── */

/** Grava o vínculo já validado (`terms.validateTerms`) e a data em que a dona salvou. */
export async function writeTerms(tx: Tx, professionalId: string, t: Terms, now: Date): Promise<ActionResult> {
  const rows = await tx
    .update(professionals)
    .set({
      bond: t.bond,
      commissionPct: t.commissionPct,
      salaryCents: t.salaryCents,
      salonPct: t.salonPct,
      rentCents: t.rentCents,
      rentPeriod: t.rentPeriod,
      payoutTo: t.payoutTo,
      canOwnOffers: t.canOwnOffers,
      termsSavedAt: now,
    })
    .where(eq(professionals.id, professionalId))
    .returning({ id: professionals.id });
  return rows.length ? ok() : fail("NOT_FOUND");
}

/** "Como recebe" de cada profissional que já tem forma de pagamento salva (só a dona recebe). */
export async function listPayouts(tx: Tx): Promise<Map<string, Payout>> {
  const rows = await tx
    .select({ id: professionals.id, method: professionals.payoutMethod, details: professionals.payoutDetails })
    .from(professionals)
    .where(isNotNull(professionals.payoutMethod));
  return new Map(rows.map((r) => [r.id, { method: r.method!, details: r.details }]));
}

/** Grava o "Como recebe" já validado (`payout.validatePayout`). */
export async function writePayout(tx: Tx, professionalId: string, p: Payout): Promise<ActionResult> {
  const rows = await tx
    .update(professionals)
    .set({ payoutMethod: p.method, payoutDetails: p.details })
    .where(eq(professionals.id, professionalId))
    .returning({ id: professionals.id });
  return rows.length ? ok() : fail("NOT_FOUND");
}

/* ───────────── convites ───────────── */

export type InviteTarget =
  { role: "professional"; professionalId: string } | { role: "admin" | "reception"; professionalId?: string };

/**
 * Gera o convite. Devolve o token em claro uma única vez (só o hash vai para o banco). Para profissional, o
 * link anterior ainda não usado é apagado (o link novo substitui o velho). `professionalHasLogin` vem de quem
 * chama, porque a tabela de vínculos não é lida dentro do salão ativo.
 */
export async function createInvite(
  tx: Tx,
  tenantId: string,
  createdBy: string,
  target: InviteTarget,
  professionalHasLogin: boolean,
  now: Date,
  email?: string | null,
): Promise<ActionResult<{ id: string; token: string; expiresAt: Date }>> {
  // Gerente e recepção só trazem profissional quando "também atendem"
  if (target.professionalId) {
    const [p] = await tx
      .select({ active: professionals.active })
      .from(professionals)
      .where(eq(professionals.id, target.professionalId));
    if (!p?.active) return fail("NOT_FOUND");
    if (professionalHasLogin) return fail("PROFESSIONAL_HAS_LOGIN");
    await tx
      .delete(teamInvites)
      .where(and(eq(teamInvites.professionalId, target.professionalId), isNull(teamInvites.usedAt)));
  }
  const token = newInviteToken();
  const expiresAt = inviteExpiresAt(now);
  const [row] = await tx
    .insert(teamInvites)
    .values({
      tenantId,
      tokenHash: hashInviteToken(token),
      role: target.role,
      professionalId: target.professionalId ?? null,
      email: email ?? null,
      expiresAt,
      createdBy,
    })
    .returning({ id: teamInvites.id });
  return ok({ id: row!.id, token, expiresAt });
}

/** Convites ainda válidos (sem o token: ele só existe no momento em que é gerado). */
export async function listPendingInvites(tx: Tx, now: Date) {
  return tx
    .select({
      id: teamInvites.id,
      role: teamInvites.role,
      professionalId: teamInvites.professionalId,
      expiresAt: teamInvites.expiresAt,
      delivery: teamInvites.delivery,
    })
    .from(teamInvites)
    .where(and(isNull(teamInvites.usedAt), gt(teamInvites.expiresAt, now)))
    .orderBy(asc(teamInvites.createdAt));
}

export async function revokeInvite(tx: Tx, id: string): Promise<ActionResult> {
  const rows = await tx
    .delete(teamInvites)
    .where(and(eq(teamInvites.id, id), isNull(teamInvites.usedAt)))
    .returning({ id: teamInvites.id });
  return rows.length ? ok() : fail("NOT_FOUND");
}
