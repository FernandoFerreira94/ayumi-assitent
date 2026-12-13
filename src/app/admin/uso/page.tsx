import type { Metadata } from "next";
import { TileTitle } from "@/components/ui/Icon";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { parseMonth } from "@/features/admin/month";
import { AdminShell } from "@/features/admin/ui/AdminShell";
import { KpiCard } from "@/features/admin/ui/KpiCard";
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
      <MonthNav basePath="/admin/uso" month={month} now={now} />
      <h2 className="sr-only">Resumo</h2>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <KpiCard icon="users" tint="blue" tone="brand" label="Estabelecimentos" value={num(s.salons)} note={`${s.active7} usaram nos últimos 7 dias`} />
        <KpiCard icon="chat" tint="green" tone="ok" label="WhatsApp ligado" value={num(s.whatsapp)} note={`de ${s.salons} estabelecimentos`} />
        <KpiCard icon="calendar" tint="lavender" label="Agendamentos" value={num(s.apptsMonth)} note={`marcados no mês, sem cancelados · ${num(s.apptsCreatedMonth)} criados no mês`} />
        <KpiCard
          icon="message"
          tint="teal"
          label="Mensagens do sistema"
          value={num(s.systemMsgsMonth)}
          note={`no mês · ${num(s.phoneMsgsMonth)} pelo celular fora da conta`}
        />
        <KpiCard
          icon="forecast"
          tint="orange"
          label="Por estabelecimento ativo"
          value={s.msgsPerActive === null ? "—" : num(s.msgsPerActive)}
          note="mensagens do sistema no mês"
        />
      </div>
      <TileTitle as="h2" icon="users" tint="blue" className="pb-3 text-lg">
        Por estabelecimento
      </TileTitle>
      <UsageTable rows={rows} now={now} />
    </AdminShell>
  );
}
