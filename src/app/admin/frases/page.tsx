import type { Metadata } from "next";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { AdminShell } from "@/features/admin/ui/AdminShell";
import { fmtMonthLong } from "@/features/admin/ui/format";
import { MonthPhrasesPanel } from "@/features/admin/ui/MonthPhrasesPanel";
import { monthName } from "@/features/owner-notices/month-name";
import { canGenerateFirst, getMonth, greetDates, targetMonth } from "@/features/owner-notices/months";
import { addDays, todayStr } from "@/lib/dates";

export const metadata: Metadata = { title: "Frases do mês" };

/** Frases do mês dos avisos: uma lista para todos os estabelecimentos, que só vale depois de aprovada. */
export default async function AdminMonthPhrasesPage({ searchParams }: PageProps<"/admin/frases">) {
  const { userId } = await requireAdmin();
  const { mes } = await searchParams;
  const today = todayStr();
  const current = today.slice(0, 7);
  const target = targetMonth(today);
  const month = mes === current ? current : target;
  await logAdminAccess({ userId, action: "view_month_phrases", target: month });
  const data = await getMonth(month);
  const next = addDays(`${current}-28`, 4).slice(0, 7);
  const emptyText = canGenerateFirst(month, today)
    ? `As frases de ${monthName(month)} ainda não foram geradas.`
    : target === current
      ? `As frases de ${monthName(next)} são geradas a partir do dia 20.`
      : "Neste mês valem as frases fixas.";

  return (
    <AdminShell
      title="Frases do mês"
      subtitle={`${fmtMonthLong(month)}, para os avisos de todos os estabelecimentos`}
      icon="calendar"
      tint="lavender"
    >
      <MonthPhrasesPanel
        // Trocar de mês recomeça a tela: nada de erro ou edição do outro mês
        key={month}
        month={month}
        data={data}
        dates={greetDates(month)}
        canGenerateFirst={canGenerateFirst(month, today)}
        emptyText={emptyText}
        months={target === current ? [] : [target, current].map((m) => ({ month: m, label: fmtMonthLong(m) }))}
      />
    </AdminShell>
  );
}
