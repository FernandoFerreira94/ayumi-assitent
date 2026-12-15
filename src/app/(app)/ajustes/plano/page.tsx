import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/ui/PageShell";
import { PlanCard } from "@/features/billing/ui/PlanCard";
import { parseSiteChoice } from "@/features/billing/site-choice";
import { loadPlanView } from "@/features/billing/view";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Plano" };

type Params = { voltou?: string; plano?: string; ia?: string; periodo?: string };

/**
 * Ajustes > Plano. Com a cobrança desligada a seção não existe (404); `?voltou=1` é a volta do Mercado Pago;
 * `?plano=&ia=&periodo=` (escolha feita no site) abre a folha de assinar já marcada.
 */
export default async function PlanoPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { tenantId, userEmail } = await requireTenantFor("/ajustes/plano");
  const view = await loadPlanView(tenantId, userEmail);
  if (view.state === "off") notFound();
  const { voltou, plano, ia, periodo } = await searchParams;
  const choice = parseSiteChoice(new URLSearchParams({ plano: plano ?? "", ia: ia ?? "", periodo: periodo ?? "" }));

  return (
    <PageShell back backDesktop backHref="/ajustes" title="Plano">
      <div className="md:mx-auto md:max-w-[520px]">
        <PlanCard view={view} returned={voltou === "1"} choice={choice} />
      </div>
    </PageShell>
  );
}
