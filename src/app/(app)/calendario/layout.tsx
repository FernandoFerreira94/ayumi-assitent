import { connection } from "next/server";
import { Suspense } from "react";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { syncExternalCalendars } from "@/features/blocks/external-sync";
import { CalendarShell } from "@/features/calendar/CalendarShell";
import { loadYearDays } from "@/features/calendar/data";
import { getHours } from "@/features/hours/core";
import { todayStr } from "@/lib/dates";
import { requireTenant } from "@/lib/tenant";
import { ownAgendaId } from "@/features/team/permissions";
import { CalendarSkeleton } from "./CalendarSkeleton";

/**
 * O Calendário é um componente só: a casca (ano e mês, gestos e zoom) fica montada aqui no layout,
 * que não recarrega ao trocar a URL. Só a visão de dia vem do servidor, pela página.
 */
export default function CalendarioLayout({ children }: LayoutProps<"/calendario">) {
  return (
    <Suspense fallback={<CalendarSkeleton />}>
      <CalendarData>{children}</CalendarData>
    </Suspense>
  );
}

async function CalendarData({ children }: { children: React.ReactNode }) {
  await connection(); // "hoje" depende do relógio
  const today = todayStr();
  const year = today.slice(0, 4);
  const me = await requireTenant();
  const { tenantId } = me;
  const own = ownAgendaId(me);
  // Eventos do Google/iPhone aparecem em cinza no mês: traz os novos antes (no máximo a cada 2 min, nunca lança)
  await syncExternalCalendars(tenantId);
  const { days, hours } = await withTenant(tenantId, async (tx) => ({
    days: await loadYearDays(tx, year, own),
    hours: await getHours(tx, own),
  }));
  return (
    <PageShell title="Calendário">
      <CalendarShell
        today={today}
        year={year}
        days={days}
        closedWeekdays={hours.flatMap((h, i) => (h ? [] : [i]))}
        // Profissional (D5): sem a visão de ano (a página também redireciona ?v=ano)
        yearView={me.role !== "professional"}
      >
        {children}
      </CalendarShell>
    </PageShell>
  );
}
