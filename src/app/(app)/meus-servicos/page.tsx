import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { connection } from "next/server";
import { EmptyState } from "@/components/feedback/EmptyState";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant, type Tx } from "@/db/client";
import { professionals, tenants } from "@/db/schema";
import { monthRange } from "@/features/finance/period";
import { formatDuration, type CatalogService } from "@/features/services/catalog";
import { doneInRange, listServices, upcomingByService } from "@/features/services/core";
import { ServicesCatalog } from "@/features/services/ServicesCatalog";
import { salesByService } from "@/features/services/stats";
import { servicesForProfessional } from "@/features/services/team-core";
import { formatBRL, todayStr } from "@/lib/dates";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Meus serviços" };

/** Serviços dela para editar (Aluguel), sem receita. */
async function ownCatalog(tx: Tx, professionalId: string): Promise<CatalogService[]> {
  const { range } = monthRange(todayStr().slice(0, 7));
  const [rows, upcoming, done] = await Promise.all([listServices(tx), upcomingByService(tx), doneInRange(tx, range)]);
  const sales = salesByService(done);
  return rows
    .filter((s) => s.ownerProfessionalId === professionalId)
    .map((s) => ({
      id: s.id,
      name: s.name,
      durationMin: s.durationMin,
      priceCents: s.priceCents,
      priceFrom: s.priceFrom,
      bufferMin: s.bufferMin,
      color: s.color,
      notes: s.notes,
      bookable: s.bookable,
      showInSlots: s.showInSlots,
      returnDays: s.returnDays,
      ownerProfessionalId: s.ownerProfessionalId,
      upcoming: upcoming.get(s.id) ?? 0,
      month: { count: sales.get(s.id)?.count ?? 0, cents: 0 },
    }));
}

export default async function MeusServicosPage() {
  await connection(); // "este mês" depende de hoje
  const { tenantId, professionalId } = await requireTenantFor("/meus-servicos");
  const data = await withTenant(tenantId, async (tx) => {
    if (!professionalId) return null;
    const [me] = await tx.select({ bond: professionals.bond }).from(professionals).where(eq(professionals.id, professionalId));
    if (me?.bond === "rent") return { rents: true as const, services: await ownCatalog(tx, professionalId) };
    const [salon] = await tx.select({ ownerName: tenants.ownerName }).from(tenants).where(eq(tenants.id, tenantId));
    return {
      rents: false as const,
      services: await servicesForProfessional(tx, professionalId),
      ownerName: salon?.ownerName,
    };
  });

  return (
    <PageShell title="Meus serviços">
      {data?.rents ? (
        <div className="grid gap-3">
          <p className="rounded-2xl bg-ok/10 px-4 py-3 text-sm font-semibold">
            <b>Você aluga o espaço.</b> Os serviços e preços são seus: crie, edite e pause quando quiser.
          </p>
          <ServicesCatalog services={data.services} startWithNew={false} showRevenue={false} />
        </div>
      ) : (
        <div className="grid gap-3">
          <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
            <b>Os serviços são do estabelecimento.</b> Aqui ficam os que você faz, com o seu preço. Para mudar, fale com{" "}
            {data?.ownerName ? `a ${data.ownerName}` : "quem administra o estabelecimento"}.
          </p>
          {data?.services.length ? (
            <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
              {data.services.map((s) => (
                <li key={s.id} className="flex items-center gap-2.5 border-t border-line px-3 py-2.5 first:border-t-0">
                  <span
                    className="h-9 w-2.5 rounded-md"
                    style={{ background: `var(--svc-${s.color})` }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <b className="block break-words text-[15px]">{s.name}</b>
                    <span className="text-xs font-semibold text-muted">{formatDuration(s.durationMin)}</span>
                  </span>
                  <span className="text-right text-sm font-bold tabular-nums">
                    {s.priceFrom ? <small className="block text-xs font-semibold text-muted">a partir de</small> : null}
                    {formatBRL(s.priceCents)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon="scissors"
              title="Nenhum serviço para você ainda"
              description="Quando o estabelecimento marcar o que você faz, aparece aqui."
            />
          )}
        </div>
      )}
    </PageShell>
  );
}
