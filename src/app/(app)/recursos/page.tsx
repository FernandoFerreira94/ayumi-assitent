import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageShell } from "@/components/ui/PageShell";
import { getDb, withTenant } from "@/db/client";
import { agentAccess } from "@/features/agenda-ia/access";
import { tenants } from "@/db/schema";
import { iosStoreRequest } from "@/features/install/server";
import { FeaturesPanel } from "@/features/salon/FeaturesPanel";
import { getFeatures, markFeaturesSeen } from "@/features/salon/features";
import { canAs } from "@/features/team/permissions";
import { PageTourGate } from "@/features/tour/PageTourGate";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Recursos do estabelecimento" };

/**
 * Recursos: plano e recursos do salão que a dona liga e desliga. Gerente e profissional não abrem.
 * Saiu de Ajustes no segmento 2A (o endereço antigo redireciona para cá).
 */
export default async function RecursosPage() {
  const me = await requireTenantFor("/recursos");
  if (!canAs(me, "salon.features")) redirect("/agenda");
  const [[salon], features, agent] = await Promise.all([
    getDb().select({ plan: tenants.plan }).from(tenants).where(eq(tenants.id, me.tenantId)),
    withTenant(me.tenantId, async (tx) => {
      // Abrir Recursos marca o passo "Recursos do estabelecimento" do passo a passo da equipe
      await markFeaturesSeen(tx);
      return getFeatures(tx);
    }),
    agentAccess(me.tenantId).then((a) => a === "ready"),
  ]);
  return (
    <>
      <PageShell back title="Recursos do estabelecimento">
        <FeaturesPanel plan={salon?.plan ?? "individual"} features={features} iosStore={await iosStoreRequest()} agent={agent} />
      </PageShell>
      <Suspense fallback={null}>
        <PageTourGate id="recursos" />
      </Suspense>
    </>
  );
}
