import "server-only";
import { eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { professionals, tenants, workingHours } from "@/db/schema";
import { getSetupFlags } from "@/features/salon/features";
import { shellStatus } from "@/features/shell/status";
import { ownerProfessionalOf } from "./commission-server";
import { listPendingInvites } from "./core";
import { membersOf } from "./membership";
import type { Actor } from "./permissions";
import { setupState, type SetupState } from "./setup-checklist";

export type TeamSetup = SetupState & { /** Profissionais (fora a dona) que já entram no app */ accepted: number };

const HIDDEN: TeamSetup = { show: false, doneCount: 0, steps: [], accepted: 0 };

/**
 * Junta os dados do passo a passo da equipe (`setupState`). `memberships` e o plano só o dono do banco lê, por isso
 * ficam fora da transação do salão (regra I1). Gerente e profissional nem consultam; salão individual que não
 * respondeu "com equipe" (ou passo a passo dispensado) para depois de ler só o plano e as marcas.
 */
export async function teamSetupState(actor: Actor & { tenantId: string }, now = new Date()): Promise<TeamSetup> {
  if (actor.role !== "owner") return HIDDEN;
  const { tenantId } = actor;
  // Primeiro só o plano e as marcas: salão individual que não respondeu "com equipe" (ou dispensado) para aqui
  const [[tenant], flags] = await Promise.all([
    getDb().select({ plan: tenants.plan }).from(tenants).where(eq(tenants.id, tenantId)),
    withTenant(tenantId, (tx) => getSetupFlags(tx)),
  ]);
  const plan = tenant?.plan ?? "individual";
  if ((plan !== "empresa" && !flags.worksWithTeam) || flags.teamSetupDismissedAt) return HIDDEN;

  const [members, ownerPro, data] = await Promise.all([
    membersOf(tenantId),
    ownerProfessionalOf(tenantId),
    withTenant(tenantId, async (tx) => ({
      pros: await tx
        .select({
          id: professionals.id,
          termsSavedAt: professionals.termsSavedAt,
          feed: professionals.calendarTokenHash,
        })
        .from(professionals)
        .where(eq(professionals.active, true)),
      hours: new Set(
        (await tx.selectDistinct({ id: workingHours.professionalId }).from(workingHours)).map((r) => r.id),
      ),
      invites: await listPendingInvites(tx, now),
    })),
  ]);

  const { google, whatsapp } = await shellStatus(tenantId, actor.professionalId);
  const owner = data.pros.find((p) => p.id === ownerPro);
  const pros = data.pros.map((p) => ({
    id: p.id,
    isOwner: p.id === ownerPro,
    hasLogin: members.some((m) => m.professionalId === p.id),
    // Só conta o convite que chegou no celular (0143)
    hasInvite: data.invites.some(
      (i) => i.professionalId === p.id && (i.delivery === "delivered" || i.delivery === "read"),
    ),
    termsSaved: p.termsSavedAt != null,
    hasHours: data.hours.has(p.id),
  }));
  const state = setupState({
    role: actor.role,
    plan,
    worksWithTeam: flags.worksWithTeam,
    dismissed: false,
    pros,
    featuresSeen: flags.featuresSeenAt != null,
    ownerCalendar: google || !!owner?.feed,
    whatsapp: whatsapp === "open",
  });
  return { ...state, accepted: pros.filter((p) => !p.isOwner && p.hasLogin).length };
}
