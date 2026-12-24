import type { Metadata } from "next";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { parseMonth } from "@/features/admin/month";
import { AdminBlock, AdminCount } from "@/features/admin/ui/AdminBlock";
import { AdminShell } from "@/features/admin/ui/AdminShell";
import { KpiCard, KpiGrid } from "@/features/admin/ui/KpiCard";
import { MonthNav } from "@/features/admin/ui/MonthNav";
import { UsageTable } from "@/features/admin/ui/UsageTable";
import { getUsage } from "@/features/admin/usage";
import { summarizeUsage } from "@/features/admin/usage-rules";

export const metadata: Metadata = { title: "Uso" };

const num = (n: number) => new Intl.NumberFormat("pt-BR").format(n);

/** Uso real do produto (não depende da cobrança): quem está usando, quanto agenda e quanto WhatsApp gasta. */
export default async function AdminUsagePage({ searchParams }: PageProps<"/admin/uso">) {
  const { userId } = await requireAdmin();
  await logAdminAccess({ userId, action: "view_usage" });
  const now = new Date();
  const month = parseMonth((await searchParams).mes, now);
  const rows = await getUsage(month);
  const s = summarizeUsage(rows, now);

  return (
    <AdminShell title="Uso" subtitle="Dados reais dos estabelecimentos no mês escolhido" icon="forecast" tint="teal">
      <div className="grid grid-cols-1 gap-4">
        <AdminBlock id="uso-resumo" title="Resumo do mês" icon="forecast" tint="teal">
          <MonthNav basePath="/admin/uso" month={month} now={now} />
          <KpiGrid className="md:grid-cols-3 xl:grid-cols-5">
            <KpiCard tone="brand" label="Estabelecimentos" value={num(s.salons)} note={`${s.active7} usaram nos últimos 7 dias`} />
            <KpiCard tone="ok" label="WhatsApp ligado" value={num(s.whatsapp)} note={`de ${s.salons} estabelecimentos`} />
            <KpiCard label="Agendamentos" value={num(s.apptsMonth)} note={`marcados no mês, sem cancelados · ${num(s.apptsCreatedMonth)} criados no mês`} />
            <KpiCard label="Mensagens do sistema" value={num(s.systemMsgsMonth)} note={`no mês · ${num(s.phoneMsgsMonth)} pelo celular fora da conta`} />
            <KpiCard label="Por estabelecimento ativo" value={s.msgsPerActive === null ? "—" : num(s.msgsPerActive)} note="mensagens do sistema no mês" />
          </KpiGrid>
        </AdminBlock>
        <AdminBlock id="uso-lista" title="Por estabelecimento" icon="users" tint="blue" aside={<AdminCount n={rows.length} />}>
          <UsageTable rows={rows} now={now} />
        </AdminBlock>
      </div>
    </AdminShell>
  );
}
