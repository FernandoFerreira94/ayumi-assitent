import type { Metadata } from "next";
import { PageShell } from "@/components/ui/PageShell";
import { chargeDay } from "@/features/billing/pay-state";
import { checkoutOpenFor } from "@/features/billing/tenant-flag";
import { MyPlan } from "@/features/billing/ui/MyPlan";
import { loadPaid, loadPlanView } from "@/features/billing/view";
import { iosStoreRequest, nativeShellRequest } from "@/features/install/server";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Meu plano" };

/** Meu plano (menu Conta, só a dona). Abre também com a cobrança desligada: mostra o plano da conta. */
export default async function PlanoPage() {
  const { tenantId, userEmail } = await requireTenantFor("/ajustes/plano");
  const view = await loadPlanView(tenantId, userEmail);
  const now = new Date();
  const paid = await loadPaid(tenantId, now);

  return (
    <PageShell back title="Meu plano">
      <div className="md:mx-auto md:max-w-[520px]">
        <MyPlan
          view={view}
          iosStore={await iosStoreRequest()}
          native={await nativeShellRequest()}
          checkoutOpen={await checkoutOpenFor(tenantId)}
          chargeOn={chargeDay(view.trialEndsAt, paid?.until.toISOString() ?? null, now)}
        />
      </div>
    </PageShell>
  );
}
