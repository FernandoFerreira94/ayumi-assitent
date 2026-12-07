import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getMenuData } from "@/components/nav/menu-data";
import { PageShell } from "@/components/ui/PageShell";
import { loadManagement } from "@/features/management/load";
import { loadPayroll } from "@/features/payroll/load";
import { resolvePeriod } from "@/features/management/period";
import { ManagementView } from "@/features/management/ui/ManagementView";
import { todayStr } from "@/lib/dates";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Gestão" };

/**
 * Gestão (dona e gerente): o que cada profissional produziu, quanto a equipe vai receber e onde sobra horário.
 * Profissional vai para Meus números. Com menos de 2 profissionais ativas não há o que comparar: a dona vai para o
 * Financeiro e a gerente para o Painel (o menu já esconde o item). Período em `?p=` (`period.ts`).
 */
export default async function GestaoPage({ searchParams }: PageProps<"/gestao">) {
  await connection(); // o mês padrão depende de hoje
  const me = await requireTenant();
  if (me.role === "professional") redirect("/meus-numeros");
  const { activePros } = await getMenuData();
  if (activePros < 2) redirect(me.role === "owner" ? "/financeiro" : "/agenda");

  const { p } = await searchParams;
  // Só a dona com a comissão ligada vê o fechamento; ele também define o período da página (em aberto e o último fechado)
  const payroll = await loadPayroll(me);
  const period = resolvePeriod(
    typeof p === "string" ? p : undefined,
    todayStr(),
    payroll && { open: payroll.open.period, last: payroll.closings[0]?.period ?? null },
  );
  // Período de fechamento (atual/anterior com a comissão ligada): o aluguel segue a regra do fechamento; mês e datas, não
  const byClosing = payroll != null && (period.key === "atual" || (period.key === "anterior" && payroll.closings.length > 0));
  const view = await loadManagement(me, period.range, period.label, undefined, { byClosing });
  return (
    <PageShell wide title="Gestão">
      <ManagementView view={view} owner={me.role === "owner"} periodKey={period.key} payroll={payroll} />
    </PageShell>
  );
}
