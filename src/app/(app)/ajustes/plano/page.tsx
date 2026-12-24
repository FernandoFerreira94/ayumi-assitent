import type { Metadata } from "next";
import { PageShell } from "@/components/ui/PageShell";
import { MyPlan } from "@/features/billing/ui/MyPlan";
import { parseSiteChoice } from "@/features/billing/site-choice";
import { loadPlanView } from "@/features/billing/view";
import { iosStoreRequest } from "@/features/install/server";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Meu plano" };

type Params = { voltou?: string; plano?: string; ia?: string; periodo?: string };

/**
 * Meu plano (menu Conta, só a dona). Abre também com a cobrança desligada: mostra o plano da conta e troca de graça.
 * `?voltou=1` é a volta do Mercado Pago; `?plano=&ia=&periodo=` (hoje só o SeatUpgradeSheet manda) abre a folha de assinar marcada.
 */
export default async function PlanoPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { tenantId, userEmail } = await requireTenantFor("/ajustes/plano");
  const view = await loadPlanView(tenantId, userEmail);
  const { voltou, plano, ia, periodo } = await searchParams;
  const choice = parseSiteChoice(new URLSearchParams({ plano: plano ?? "", ia: ia ?? "", periodo: periodo ?? "" }));

  return (
    <PageShell back title="Meu plano">
      <div className="md:mx-auto md:max-w-[520px]">
        <MyPlan view={view} returned={voltou === "1"} choice={choice} iosStore={await iosStoreRequest()} />
      </div>
    </PageShell>
  );
}
