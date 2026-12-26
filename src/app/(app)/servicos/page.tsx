import type { Metadata } from "next";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import type { CatalogService } from "@/features/services/catalog";
import { doneInRange, listServices, upcomingByService } from "@/features/services/core";
import { salesByService } from "@/features/services/stats";
import { loadServiceTeam } from "@/features/services/team-core";
import { monthRange } from "@/features/finance/period";
import { todayStr } from "@/lib/dates";
import { connection } from "next/server";
import { ServicesCatalog } from "@/features/services/ServicesCatalog";
import { canEditServices, canSeeMoney } from "@/features/team/access";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Serviços" };

export default async function ServicosPage({ searchParams }: PageProps<"/servicos">) {
  await connection(); // "este mês" depende de hoje
  const me = await requireTenantFor("/servicos");
  const { tenantId } = me;
  const { novo, q } = await searchParams;
  const { range } = monthRange(todayStr().slice(0, 7));
  // Gerente vê o catálogo e quantos foram feitos, mas não a receita (dinheiro do salão)
  const seeMoney = canSeeMoney(me.role);
  const { services, team } = await withTenant(tenantId, async (tx) => {
    const [rows, upcoming, done] = await Promise.all([listServices(tx), upcomingByService(tx), doneInRange(tx, range)]);
    const loaded = await loadServiceTeam(tx);
    // Salão de uma pessoa só não vê nada novo
    const team = loaded.pros.filter((p) => p.active).length > 1 ? loaded : undefined;
    const sales = salesByService(done);
    const services: CatalogService[] = rows.map((s) => ({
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
      assignAll: s.assignAll,
      ownerProfessionalId: s.ownerProfessionalId,
      upcoming: upcoming.get(s.id) ?? 0,
      month: { count: sales.get(s.id)?.count ?? 0, cents: seeMoney ? (sales.get(s.id)?.cents ?? 0) : 0 },
    }));
    return { services, team };
  });

  const ownedBy = (id: string | null) => services.filter((s) => (s.ownerProfessionalId ?? null) === id).length;
  const rented = team?.pros.filter((p) => ownedBy(p.id)) ?? [];
  const subtitle = !services.length
    ? undefined
    : rented.length
      ? [`${ownedBy(null)} do estabelecimento`, ...rented.map((p) => `${ownedBy(p.id)} da ${p.name}`)].join(" · ")
      : `${services.length} ${services.length === 1 ? "serviço" : "serviços"}`;

  return (
    <PageShell
      back
      wide
      title="Serviços"
      subtitle={subtitle}
    >
      <ServicesCatalog services={services} startWithNew={novo === "1"}
        startQuery={typeof q === "string" ? q.slice(0, 200) : ""}
        readOnly={!canEditServices(me.role)}
        showRevenue={seeMoney}
        team={team}
        canTransfer={me.role === "owner"}
      />
    </PageShell>
  );
}
