import type { Metadata } from "next";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { getPlatformStats } from "@/features/admin/platform";
import { isCurrentMonth, parseMonth } from "@/features/admin/month";
import { idleSalons, pctChange, recentSalons } from "@/features/admin/platform-rules";
import { AdminBlock, AdminBlockBody } from "@/features/admin/ui/AdminBlock";
import { AdminShell } from "@/features/admin/ui/AdminShell";
import { BillingPending } from "@/features/admin/ui/BillingPending";
import { fmtPct } from "@/features/admin/ui/format";
import { KpiCard, KpiGrid } from "@/features/admin/ui/KpiCard";
import { MonthNav } from "@/features/admin/ui/MonthNav";
import { MonthBars } from "@/features/admin/ui/MonthBars";
import { IdleSalonsCard, NewSalonsCard } from "@/features/admin/ui/SalonLists";
import { getUsage } from "@/features/admin/usage";
import { summarizeUsage } from "@/features/admin/usage-rules";

export const metadata: Metadata = { title: "Visão geral" };

const num = (n: number) => new Intl.NumberFormat("pt-BR").format(n);

/** Texto da variação contra o mês passado ("+12% vs out"). */
function vsPrev(cur: number, prev: number): string {
  const p = pctChange(cur, prev);
  if (p === null) return prev === 0 && cur === 0 ? "nenhum ainda" : "primeiro mês com dados";
  return `${p > 0 ? "+" : ""}${fmtPct(p)} vs anterior`;
}

/**
 * Visão geral com números REAIS da plataforma (salões, uso, agendamentos e WhatsApp). Só agregados e nome do salão:
 * nenhum dado de cliente final. A parte de cobrança mostra estado vazio até o Mercado Pago entrar.
 */
export default async function AdminOverviewPage({ searchParams }: PageProps<"/admin">) {
  const { userId } = await requireAdmin();
  await logAdminAccess({ userId, action: "view_overview" });
  const now = new Date();
  const month = parseMonth((await searchParams).mes, now);
  const [usage, { totals: t, months }] = await Promise.all([getUsage(month), getPlatformStats(month)]);
  const u = summarizeUsage(usage, now);
  const newThisMonth = months.at(-1)?.salons ?? 0;

  return (
    <AdminShell title="Visão geral" subtitle="Números reais do Bubbly, atualizados a cada visita" icon="compass">
      <div className="grid grid-cols-1 gap-4">
        <AdminBlock id="ov-month" title={isCurrentMonth(month, now) ? "Neste mês" : "No mês"} icon="calendar" tint="blue">
          <MonthNav basePath="/admin" month={month} now={now} />
          <KpiGrid>
            <KpiCard tone="brand" label="Agendamentos" value={num(t.apptsMonth)} note={`marcados no mês · ${vsPrev(t.apptsMonth, t.apptsPrevMonth)}`} />
            <KpiCard label="Mensagens" value={num(t.msgsOutMonth)} note={`do sistema no mês · ${num(t.msgsInMonth)} recebidas`} />
          </KpiGrid>
        </AdminBlock>

        <AdminBlock id="ov-now" title="Estabelecimentos hoje" icon="users" tint="lavender">
          <KpiGrid className="xl:grid-cols-4">
            <KpiCard
              tone="brand"
              label="Cadastrados"
              value={num(u.salons)}
              note={newThisMonth ? `+${num(newThisMonth)} neste mês` : "nenhum novo neste mês"}
            />
            <KpiCard
              tone="ok"
              label="Ativos em 7 dias"
              value={num(u.active7)}
              note={u.salons ? `${fmtPct(u.active7 / u.salons)} dos estabelecimentos` : "sem estabelecimentos ainda"}
            />
            <KpiCard
              tone={u.salons && u.whatsapp < u.salons ? "wait" : "fg"}
              label="WhatsApp ligado"
              value={num(u.whatsapp)}
              note={`de ${num(u.salons)} estabelecimentos`}
            />
            <KpiCard
              label="Clientes"
              value={num(t.clients)}
              note={`nos estabelecimentos · ${num(t.users)} ${t.users === 1 ? "pessoa usa" : "pessoas usam"} o app`}
            />
          </KpiGrid>
        </AdminBlock>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <IdleSalonsCard rows={idleSalons(usage, now, 7)} now={now} />
          <NewSalonsCard rows={recentSalons(usage, now, 30)} />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <AdminBlock id="ov-appts" title="Agendamentos em 12 meses" icon="calendar" tint="blue">
            <AdminBlockBody>
              <MonthBars label="Agendamentos" points={months.map((m) => ({ month: m.month, value: m.appts }))} />
            </AdminBlockBody>
          </AdminBlock>
          <AdminBlock id="ov-salons" title="Estabelecimentos novos em 12 meses" icon="sparkles" tint="pink">
            <AdminBlockBody>
              <MonthBars label="Estabelecimentos novos" points={months.map((m) => ({ month: m.month, value: m.salons }))} />
            </AdminBlockBody>
          </AdminBlock>
        </div>

        <BillingPending what="MRR, recebido no mês, pagantes, atraso e churn" />
      </div>
    </AdminShell>
  );
}
