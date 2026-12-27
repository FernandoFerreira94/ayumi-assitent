import type { Metadata } from "next";
import { monthCostMicros, platformAgentOn } from "@/features/agenda-ia/platform";
import { getAgentAccounts } from "@/features/admin/agenda-ia-queries";
import { logAdminAccess } from "@/features/admin/audit";
import { AgendaIaCard } from "@/features/admin/ui/AgendaIaCard";
import { requireAdmin } from "@/features/admin/guard";
import { monthKey, shiftMonth } from "@/features/admin/month";
import { getCourtesyHistory, getOverview, getPayments, getTestPlanAccounts, BILLING_LIVE } from "@/features/admin/queries";
import { COURTESY_DAYS } from "@/features/billing/courtesy";
import type { CourtesyRow, PaymentRow } from "@/features/admin/types";
import { AdminShell } from "@/features/admin/ui/AdminShell";
import { BillingPending } from "@/features/admin/ui/BillingPending";
import { SubscriberSheet } from "@/features/admin/ui/SubscriberSheet";
import { SubscribersView } from "@/features/admin/ui/SubscribersView";
import { TestPlanCard } from "@/features/admin/ui/TestPlanCard";

export const metadata: Metadata = { title: "Assinantes" };

/** Assinantes: lista com abas e filtros. ?salao=<id> abre o detalhe (e fica no registro de acessos). */
export default async function AdminSubscribersPage({ searchParams }: PageProps<"/admin/assinantes">) {
  const { userId } = await requireAdmin();
  const sp = await searchParams;
  const salao = typeof sp.salao === "string" ? sp.salao : null;
  const now = new Date();
  const [rows, accounts] = await Promise.all([getOverview(), getTestPlanAccounts()]);
  const row = salao ? (rows.find((r) => r.tenantId === salao) ?? null) : null;
  const [agentOn, agentCost, agentAccounts] = await Promise.all([platformAgentOn(), monthCostMicros().catch(() => 0), getAgentAccounts()]);
  const agentCard = <AgendaIaCard enabled={agentOn} monthMicros={agentCost} accounts={agentAccounts} />;

  let payments: PaymentRow[] = [];
  let courtesies: CourtesyRow[] = [];
  if (row) {
    await logAdminAccess({ userId, action: "view_subscriber", target: row.tenantId });
    const cur = monthKey(now);
    const months = await Promise.all([0, -1, -2].map((n) => getPayments(shiftMonth(cur, n))));
    payments = months.flat().filter((p) => p.tenantId === row.tenantId);
    courtesies = await getCourtesyHistory(row.tenantId);
  } else {
    await logAdminAccess({ userId, action: "view_subscribers" });
  }

  if (!BILLING_LIVE)
    return (
      <AdminShell title="Assinantes" subtitle="Planos e situação de cada estabelecimento" icon="users" tint="blue">
        <div className="grid grid-cols-1 gap-4">
          <BillingPending what="Plano, situação (teste, ativa, em atraso) e vencimento de cada estabelecimento" />
          <TestPlanCard accounts={accounts} />
          {agentCard}
        </div>
      </AdminShell>
    );

  return (
    <AdminShell title="Assinantes" subtitle={`${rows.length} estabelecimentos com assinatura`} icon="users" tint="blue">
      <div className="grid grid-cols-1 gap-4">
        <SubscribersView rows={rows} />
        <TestPlanCard accounts={accounts} />
        {agentCard}
      </div>
      <SubscriberSheet row={row} payments={payments} courtesies={courtesies} courtesyChoices={COURTESY_DAYS} />
    </AdminShell>
  );
}
