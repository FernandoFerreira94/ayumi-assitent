import type { Metadata } from "next";
import { PageShell } from "@/components/ui/PageShell";
import { eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { listHolidays, placeOf } from "@/features/holidays/core";
import { HolidaysCard } from "@/features/holidays/HolidaysCard";
import { getHours } from "@/features/hours/core";
import { HoursForm } from "@/features/hours/HoursForm";
import { canAs, ownAgendaId } from "@/features/team/permissions";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Expediente" };

/** Ajustes > Expediente: dias, horários e pausa. A agenda e as vagas seguem daqui. */
export default async function ExpedientePage() {
  const me = await requireTenant();
  const { week, salon, holidays } = await withTenant(me.tenantId, async (tx) => ({
    week: await getHours(tx, ownAgendaId(me)),
    salon: (await tx.select().from(tenants).where(eq(tenants.id, me.tenantId)))[0],
    holidays: await listHolidays(tx),
  }));
  return (
    <PageShell back backDesktop backHref="/ajustes" title="Expediente">
      <section id="expediente" aria-label="Expediente" className="scroll-mt-6">
        <HoursForm week={week} />
      </section>
      <HolidaysCard
        on={salon?.holidaysOff ?? true}
        place={salon ? placeOf(salon) : { city: null, state: null }}
        holidays={holidays}
        canEdit={canAs(me, "salon.settings")}
      />
    </PageShell>
  );
}
