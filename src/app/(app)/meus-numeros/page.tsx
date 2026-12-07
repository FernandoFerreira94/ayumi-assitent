import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { PageShell } from "@/components/ui/PageShell";
import { loadMyNumbers, loadMyPayrollPeriods } from "@/features/management/load";
import { previousPeriod, resolvePeriod } from "@/features/management/period";
import { periodLabel } from "@/features/payroll/period";
import { MyNumbersView } from "@/features/management/ui/MyNumbersView";
import { todayStr } from "@/lib/dates";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Meus números" };

/**
 * Meus números (profissional): só os números dela, da agenda do próprio login (o loader usa `ownAgendaId`, nunca um
 * id da URL). Dona e gerente acompanham na Gestão. Período em `?p=` (`period.ts`): com a comissão ligada "atual" e
 * "anterior" são os períodos de fechamento (o em aberto e o último fechado), como na Gestão; sem ela, o mês. A
 * variação compara com o período anterior (`previousPeriod`).
 */
export default async function MeusNumerosPage({ searchParams }: PageProps<"/meus-numeros">) {
  await connection(); // o mês padrão depende de hoje
  const me = await requireTenant();
  if (me.role !== "professional") redirect("/gestao");

  const { p, fechamento } = await searchParams;
  const today = todayStr();
  const payroll = await loadMyPayrollPeriods(me, today);
  const period = resolvePeriod(typeof p === "string" ? p : undefined, today, payroll);
  const prev = previousPeriod(period, payroll, today);
  const data = await loadMyNumbers(me, period.range, prev.range, period.label, undefined, {
    // O aluguel do período de fechamento segue a regra do fechamento; datas escolhidas seguem a do mês
    byClosing: payroll != null && period.key !== "custom",
    closingId: typeof fechamento === "string" ? fechamento : null,
  });
  return (
    <PageShell title="Meus números">
      <MyNumbersView
        data={data}
        prevLabel={prev.label}
        periodKey={period.key}
        openClosingId={typeof fechamento === "string" ? fechamento : null}
        chipLabels={payroll ? { current: periodLabel(payroll.open, today), previous: "Anterior" } : undefined}
      />
    </PageShell>
  );
}
