import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { clientServeRows } from "@/features/clients/core";
import { shareSummaries } from "@/features/contacts/share";
import { monthRange } from "@/features/finance/period";
import { getHours } from "@/features/hours/core";
import { getFeatures } from "@/features/salon/features";
import { loadCommissions } from "@/features/team/commission-server";
import { listPayouts, listPendingInvites, listProfessionals, listTerms } from "@/features/team/core";
import { membersOf } from "@/features/team/membership";
import { managerRows } from "@/features/team/access";
import { canAs } from "@/features/team/permissions";
import { TeamList, type TeamManager, type TeamMember } from "@/features/team/TeamList";
import { TeamSetupSlot } from "@/features/team/TeamSetupSlot";
import { todayStr } from "@/lib/dates";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Equipe" };

/**
 * Equipe: profissionais do salão, papéis, quem já entra no app e os convites em aberto. Só dona e gerente.
 * Saiu de Ajustes no segmento 2A (o endereço antigo redireciona para cá). Vínculo e o mês (comissão) só saem
 * do servidor para a dona.
 */
export default async function EquipePage({ searchParams }: PageProps<"/equipe">) {
  const me = await requireTenantFor("/equipe");
  if (!canAs(me, "team.manage")) redirect("/agenda");
  const owner = canAs(me, "team.terms");
  const { p } = await searchParams;
  const ym = todayStr().slice(0, 7);
  const [{ pros, invites, hours, terms, payouts, features, shares, serveRows }, members] = await Promise.all([
    withTenant(me.tenantId, async (tx) => {
      const pros = await listProfessionals(tx);
      const hours = new Map<string, Awaited<ReturnType<typeof getHours>>>();
      for (const p of pros) hours.set(p.id, await getHours(tx, p.id));
      return {
        pros,
        invites: await listPendingInvites(tx, new Date()),
        hours,
        terms: owner ? await listTerms(tx) : null,
        // "Como recebe" (chave Pix, conta): só a dona; a gerente nem recebe o dado
        payouts: owner ? await listPayouts(tx) : null,
        features: await getFeatures(tx),
        // "Clientes dela" (só a dona, e só quando há equipe)
        shares: owner ? await shareSummaries(tx) : null,
        serveRows: owner && pros.filter((p) => p.active).length > 1 ? await clientServeRows(tx) : null,
      };
    }),
    membersOf(me.tenantId),
  ]);
  const month = owner && features.commissionEnabled ? await loadCommissions(me.tenantId, ym) : [];

  const team: TeamMember[] = pros.map((p) => {
    const login = members.find((m) => m.professionalId === p.id);
    const invite = invites.find((i) => i.professionalId === p.id);
    const row = month.find((c) => c.professionalId === p.id);
    const share = shares?.get(p.id);
    const clients =
      serveRows && p.active && login?.role === "professional"
        ? {
            served: serveRows.filter((r) => r.professionalId === p.id && r.done > 0).length,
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
      inviteId: invite?.id ?? null,
      hours: hours.get(p.id) ?? [],
      terms: terms?.get(p.id) ?? null,
      payout: payouts?.get(p.id) ?? null,
      month: row
        ? {
            services: row.services,
            receivedCents: row.receivedCents,
            professionalCents: row.professionalCents,
            salonCents: row.salonCents,
            rentCents: row.rentCents,
            salaryCents: row.salaryCents,
            workedDays: row.workedDays,
            direction: row.direction,
            balanceCents: row.balanceCents,
          }
        : null,
    };
  });
  const managers: TeamManager[] = managerRows(members);
  const adminInvites = invites
    .filter((i) => i.role === "admin")
    .map((i) => ({ id: i.id, expiresAt: i.expiresAt.toISOString() }));
  const admins = members.filter((m) => m.role === "admin").length;
  const monthLabel = monthRange(ym).label.split(" ")[0]!.toLocaleLowerCase("pt-BR");
  return (
    <PageShell back title="Equipe">
      {owner ? <TeamSetupSlot actor={me} /> : null}
      <TeamList
        team={team}
        managers={managers}
        adminInvites={adminInvites}
        admins={admins}
        canInviteAdmin={me.role === "owner"}
        viewer={owner ? "owner" : "admin"}
        commissionEnabled={features.commissionEnabled}
        monthLabel={monthLabel}
        openId={typeof p === "string" ? p : undefined}
      />
    </PageShell>
  );
}
