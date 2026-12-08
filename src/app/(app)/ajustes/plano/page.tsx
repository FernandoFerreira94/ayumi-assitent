import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/ui/PageShell";
import { PlanCard } from "@/features/billing/ui/PlanCard";
import { loadPlanView } from "@/features/billing/view";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Plano" };

/** Ajustes > Plano. Com a cobrança desligada a seção não existe (404); `?voltou=1` é a volta do Mercado Pago. */
export default async function PlanoPage({ searchParams }: { searchParams: Promise<{ voltou?: string }> }) {
  const { tenantId, userEmail } = await requireTenant();
  const view = await loadPlanView(tenantId, userEmail);
  if (view.state === "off") notFound();
  const { voltou } = await searchParams;

  return (
    <PageShell back backDesktop backHref="/ajustes" title="Plano">
      <div className="md:mx-auto md:max-w-[520px]">
        <PlanCard view={view} returned={voltou === "1"} />
      </div>
    </PageShell>
  );
}
