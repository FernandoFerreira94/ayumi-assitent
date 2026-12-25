import type { Metadata } from "next";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { receivedInMonth } from "@/features/admin/metrics";
import { parseMonth } from "@/features/admin/month";
import { getPayments, BILLING_LIVE } from "@/features/admin/queries";
import { AdminBlock } from "@/features/admin/ui/AdminBlock";
import { AdminShell } from "@/features/admin/ui/AdminShell";
import { BillingPending } from "@/features/admin/ui/BillingPending";
import { formatBRL } from "@/features/admin/ui/format";
import { KpiCard, KpiGrid } from "@/features/admin/ui/KpiCard";
import { MonthNav } from "@/features/admin/ui/MonthNav";
import { PaymentsView } from "@/features/admin/ui/PaymentsView";

export const metadata: Metadata = { title: "Pagamentos" };

/** Pagamentos do mês (?mes=YYYY-MM): totais, lista filtrável e exportar CSV. */
export default async function AdminPaymentsPage({ searchParams }: PageProps<"/admin/pagamentos">) {
  const { userId } = await requireAdmin();
  await logAdminAccess({ userId, action: "view_payments" });
  if (!BILLING_LIVE)
    return (
      <AdminShell title="Pagamentos" subtitle="Tudo o que entrou e saiu no mês" icon="wallet" tint="green">
        <BillingPending what="Pagamentos do mês, taxas, estornos e o CSV para o contador" />
      </AdminShell>
    );
  const now = new Date();
  const month = parseMonth((await searchParams).mes, now);
  const payments = await getPayments(month);
  const got = receivedInMonth(payments);
  return (
    <AdminShell title="Pagamentos" subtitle="Tudo o que entrou e saiu no mês" icon="wallet" tint="green">
      <div className="grid grid-cols-1 gap-4">
        <AdminBlock id="pag-resumo" title="Resumo do mês" icon="wallet" tint="green">
          <MonthNav basePath="/admin/pagamentos" month={month} now={now} />
          <KpiGrid className="lg:grid-cols-4">
            <KpiCard tone="ok" label="Líquido" value={formatBRL(got.netCents)} note={`${got.approvedCount} aprovados`} />
            <KpiCard tone="brand" label="Bruto" value={formatBRL(got.grossCents)} />
            <KpiCard label="Taxas" value={formatBRL(got.feeCents)} note="Mercado Pago" />
            <KpiCard
              tone={got.refundedCents > 0 ? "fail" : "fg"}
              label="Estornos"
              value={formatBRL(got.refundedCents)}
              note={got.refundedCents ? "estorno ou contestação" : "nenhum"}
              alert={got.refundedCents > 0}
            />
          </KpiGrid>
        </AdminBlock>

        <PaymentsView payments={payments} exportHref={`/admin/pagamentos/export?mes=${month}`} />
      </div>
    </AdminShell>
  );
}
