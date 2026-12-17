import type { Metadata } from "next";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { getHours } from "@/features/hours/core";
import { HoursForm } from "@/features/hours/HoursForm";
import { bondOf } from "@/features/management/queries";
import { canEditOwnHours } from "@/features/team/access";
import { ownAgendaId } from "@/features/team/permissions";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Expediente" };

/** Ajustes > Expediente: dias, horários e pausa. A agenda e as vagas seguem daqui. */
export default async function ExpedientePage() {
  const me = await requireTenant();
  const mine = ownAgendaId(me);
  const { week, readOnly } = await withTenant(me.tenantId, async (tx) => ({
    week: await getHours(tx, mine),
    readOnly: mine ? !canEditOwnHours(me.role, await bondOf(tx, mine)) : false,
  }));
  return (
    <PageShell back backDesktop backHref="/ajustes" title="Expediente">
      <section id="expediente" aria-label="Expediente" className="scroll-mt-6">
        <HoursForm week={week} readOnly={readOnly} />
      </section>
    </PageShell>
  );
}
