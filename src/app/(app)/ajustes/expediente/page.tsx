import type { Metadata } from "next";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { Icon, IconTile } from "@/components/ui/Icon";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { professionals, tenants } from "@/db/schema";
import { listHolidays, placeOf } from "@/features/holidays/core";
import { HolidaysCard } from "@/features/holidays/HolidaysCard";
import { getHours } from "@/features/hours/core";
import { HoursForm } from "@/features/hours/HoursForm";
import { canOpenPath } from "@/features/team/access";
import { canAs, hoursAgendaId } from "@/features/team/permissions";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Expediente" };

/** Ajustes > Expediente: dias, horários e pausa. A agenda e as vagas seguem daqui. */
export default async function ExpedientePage() {
  const me = await requireTenant();
  const own = hoursAgendaId(me);
  const { week, pros, salon, holidays } = await withTenant(me.tenantId, async (tx) => ({
    week: await getHours(tx, own),
    pros: await tx
      .select({ id: professionals.id, name: professionals.displayName })
      .from(professionals)
      .where(eq(professionals.active, true))
      .orderBy(asc(professionals.position), asc(professionals.createdAt)),
    salon: (await tx.select().from(tenants).where(eq(tenants.id, me.tenantId)))[0],
    holidays: await listHolidays(tx),
  }));
  // Com equipe o título diz de quem é; os outros horários ficam na Equipe
  const team = pros.length >= 2;
  const person = team ? (pros.find((p) => p.id === own) ?? pros[0]) : undefined;
  return (
    <PageShell back backDesktop backHref="/ajustes" title="Expediente">
      <section id="expediente" aria-label="Expediente" className="grid scroll-mt-6 gap-4">
        <HoursForm week={week} title={person ? `Horário de ${person.name.split(" ")[0]}` : undefined} />
        {team && canOpenPath(me.role, "/equipe") ? (
          <Link href="/equipe" className="glass flex min-h-15 items-center gap-3 rounded-[1.75rem] px-4 py-3">
            <IconTile name="users" tint="lavender" />
            <span className="min-w-0 flex-1">
              <b className="block text-[17px]">Horários da equipe</b>
              <span className="block text-sm font-semibold text-muted">Os das outras pessoas ficam na Equipe</span>
            </span>
            <Icon name="arrowRight" size={16} className="text-muted/60" />
          </Link>
        ) : null}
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
