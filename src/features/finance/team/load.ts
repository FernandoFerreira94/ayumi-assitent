import "server-only";
import { sql } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { monthRange, shiftMonth } from "@/features/finance/period";
import { getFeatures } from "@/features/salon/features";
import { commissionsForMonth } from "@/features/team/commission";
import { ownerProfessionalOf } from "@/features/team/commission-server";
import { buildTeamView, type TeamFinanceView } from "./core";
import { serviceRevenue, weeklyRevenue } from "./queries";

/** Aba Equipe do mês "YYYY-MM". Só a dona: a tela inteira é dinheiro da equipe. */
export async function loadTeamFinance(me: { tenantId: string; role: string }, ym: string): Promise<TeamFinanceView> {
  if (me.role !== "owner") throw new Error("FORBIDDEN");
  // `memberships` só o dono do banco lê: fora da transação do salão
  const ownerProfessionalId = await ownerProfessionalOf(me.tenantId);
  const { range, label } = monthRange(ym);

  return withTenant(me.tenantId, async (tx) => {
    const { commissionEnabled } = await getFeatures(tx);
    // sem `ownerProfessionalId`: a dona entra na lista
    const rows = await commissionsForMonth(tx, ym);
    const prevRows = await commissionsForMonth(tx, shiftMonth(ym, -1));
    const weekly = await weeklyRevenue(tx, range);
    const all = await serviceRevenue(tx, range);
    const byPro = new Map<string, Awaited<ReturnType<typeof serviceRevenue>>>();
    for (const r of rows) {
      if (r.services) byPro.set(r.professionalId, await serviceRevenue(tx, range, r.professionalId));
    }
    const meta = await tx.execute<{ id: string; color: string | null; active: boolean }>(
      sql`select id, color, active from professionals`,
    );

    return buildTeamView({
      ym,
      label: label.split(" ")[0]!.toLowerCase(),
      commissionEnabled,
      ownerProfessionalId,
      rows,
      prevRows,
      meta: new Map(meta.map((p) => [p.id, { color: p.color, active: p.active }])),
      weekly,
      services: { all, byPro },
    });
  });
}
