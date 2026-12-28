import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { PageShell } from "@/components/ui/PageShell";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { checkoutOpenFor } from "@/features/billing/tenant-flag";
import { tenantInCourtesy } from "@/features/billing/view";
import { servedCounts } from "@/features/clients/core";
import { shareSummaries } from "@/features/contacts/share";
import { monthRange } from "@/features/finance/period";
import { getHours } from "@/features/hours/core";
import { photoUrl } from "@/features/team/photo";
import { getFeatures } from "@/features/salon/features";
import { monthSummaryOf } from "@/features/team/commission";
import { loadCommissions } from "@/features/team/commission-server";
import { listPayouts, listPendingInvites, listProfessionals, listTerms } from "@/features/team/core";
import { monthsEndingAt, shortMonth } from "@/features/team/overview";
import { loadTeamOverview } from "@/features/team/overview-server";
import { membersOf } from "@/features/team/membership";
import { managerRows } from "@/features/team/access";
import { canAs } from "@/features/team/permissions";
import { showTeamRules } from "@/features/team/team-rules";
import { TeamRules } from "@/features/team/TeamRules";
import { TeamList, type TeamManager, type TeamMember } from "@/features/team/TeamList";
import { TeamSetupSlot } from "@/features/team/TeamSetupSlot";
import { todayStr } from "@/lib/dates";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Equipe" };

/**
 * Equipe: profissionais do salão, papéis, quem já entra no app e os convites em aberto. Só dona e gerente.
 * Saiu de Ajustes no segmento 2A (o endereço antigo redireciona para cá). Vínculo e o mês (dinheiro) só saem
 * do servidor para a dona; o resumo (agora, atendimentos, ocupação) não tem valores.
 */
export default async function EquipePage({ searchParams }: PageProps<"/equipe">) {
  const me = await requireTenantFor("/equipe");
  if (!canAs(me, "team.manage")) redirect("/agenda");
  const owner = canAs(me, "team.terms");
  const { p, regras } = await searchParams;
  const now = new Date();
  const ym = todayStr(now).slice(0, 7);
  // `memberships` só o dono do banco lê: antes da transação do salão
  const members = await membersOf(me.tenantId);
  const [salon] = await getDb().select({ plan: tenants.plan }).from(tenants).where(eq(tenants.id, me.tenantId));
  const { pros, invites, hours, terms, payouts, features, shares, served, overview } = await withTenant(me.tenantId, async (tx) => {
    const pros = await listProfessionals(tx);
    const hours = new Map<string, Awaited<ReturnType<typeof getHours>>>();
    for (const p of pros) hours.set(p.id, await getHours(tx, p.id));
    return {
      pros,
      invites: await listPendingInvites(tx, now),
      hours,
      terms: owner ? await listTerms(tx) : null,
      // "Como recebe" (chave Pix, conta): só a dona; a gerente nem recebe o dado
      payouts: owner ? await listPayouts(tx) : null,
      features: await getFeatures(tx),
      // "Clientes dela" (só a dona, e só quando há equipe)
      shares: owner ? await shareSummaries(tx) : null,
      served: owner && pros.filter((p) => p.active).length > 1 ? await servedCounts(tx) : null,
      overview: await loadTeamOverview(
        tx,
        now,
        ym,
        pros.map((p) => ({ id: p.id, active: p.active, hasAccess: members.some((m) => m.professionalId === p.id) })),
      ),
    };
  });
  // Com a comissão desligada a dona ainda vê o recebido. A linha dela vem à parte: a comissão do mês a deixa fora
  const ownerRow = members.find((m) => m.role === "owner")?.professionalId;
  const month = owner
    ? [
        ...(await loadCommissions(me.tenantId, ym)),
        ...(ownerRow ? await loadCommissions(me.tenantId, ym, ownerRow) : []),
      ]
    : [];

  const team: TeamMember[] = pros.map((p) => {
    const login = members.find((m) => m.professionalId === p.id);
    const invite = invites.find((i) => i.professionalId === p.id);
    const row = month.find((c) => c.professionalId === p.id);
    const share = shares?.get(p.id);
    const clients =
      served && p.active && login?.role === "professional"
        ? {
            served: served.get(p.id) ?? 0,
            imported: share?.importedCount ?? 0,
            status: share?.status ?? ("none" as const),
            sharedAt: share?.lastImportAt?.toISOString() ?? null,
          }
        : null;
    return {
      clients,
      id: p.id,
      name: p.name,
      color: p.color,
      active: p.active,
      access: login ? (login.role === "owner" ? "owner" : "login") : null,
      role: login?.role ?? null,
      userId: owner ? (login?.userId ?? null) : null,
      invitedUntil: invite?.expiresAt.toISOString() ?? null,
      inviteLocked: !!invite?.lockedAt,
      inviteId: invite?.id ?? null,
      hours: hours.get(p.id) ?? [],
      phone: p.phone,
      photoUrl: photoUrl(p.id, p.photoUpdatedAt),
      terms: terms?.get(p.id) ?? null,
      payout: payouts?.get(p.id) ?? null,
      payroll: owner && features.commissionEnabled ? { own: p.payrollPeriod, salon: features.payrollPeriod } : null,
      month: row ? monthSummaryOf(row) : null,
      overview: overview.byId.get(p.id),
    };
  });
  const managers: TeamManager[] = managerRows(members);
  // Sem vaga, a folha leva ao pagamento só com o cadastro aberto e sem cortesia; senão, ao suporte
  const billingOn = (await checkoutOpenFor(me.tenantId)) && !(await tenantInCourtesy(me.tenantId));
  // Convites sem agenda (gerente e recepção): os com profissional aparecem na linha dela
  const adminInvites = invites.flatMap((i) =>
    (i.role === "admin" || i.role === "reception") && !i.professionalId
      ? [{ id: i.id, expiresAt: i.expiresAt.toISOString(), role: i.role, locked: !!i.lockedAt }]
      : [],
  );
  const monthLabel = monthRange(ym).label.split(" ")[0]!.toLocaleLowerCase("pt-BR");
  return (
    <PageShell back wide title="Equipe">
      {owner ? <TeamSetupSlot actor={me} /> : null}
      <TeamList
        team={team}
        managers={managers}
        adminInvites={adminInvites}
        canInviteAdmin={me.role === "owner"}
        viewer={owner ? "owner" : "admin"}
        commissionEnabled={features.commissionEnabled}
        monthLabel={monthLabel}
        chartLabels={monthsEndingAt(ym, 6).map(shortMonth)}
        teamMonths={overview.teamMonths}
        openId={typeof p === "string" ? p : undefined}
        salonWeek={hours.get(pros.find((x) => x.active)?.id ?? "")}
        billingOn={billingOn}
      />
      {showTeamRules({ owner, plan: salon?.plan ?? "individual", activePros: pros.filter((p) => p.active).length }) ? (
        <TeamRules features={features} initialOpen={regras === "1"} />
      ) : null}
    </PageShell>
  );
}
