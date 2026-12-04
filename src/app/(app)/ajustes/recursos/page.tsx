import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { PageShell } from "@/components/ui/PageShell";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { FeaturesPanel } from "@/features/salon/FeaturesPanel";
import { getFeatures, markFeaturesSeen } from "@/features/salon/features";
import { canAs } from "@/features/team/permissions";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Recursos do estabelecimento" };

/** Ajustes > Recursos: plano e recursos do salão que a dona liga e desliga. Gerente e profissional não abrem. */
export default async function RecursosPage() {
  const me = await requireTenantFor("/ajustes/recursos");
  if (!canAs(me, "salon.features")) redirect("/ajustes");
  const [[salon], features] = await Promise.all([
    getDb().select({ plan: tenants.plan }).from(tenants).where(eq(tenants.id, me.tenantId)),
    withTenant(me.tenantId, async (tx) => {
      // Abrir Recursos marca o passo "Recursos do estabelecimento" do passo a passo da equipe
      await markFeaturesSeen(tx);
      return getFeatures(tx);
    }),
  ]);
  return (
    <PageShell back backDesktop backHref="/ajustes" title="Recursos do estabelecimento">
      <FeaturesPanel plan={salon?.plan ?? "individual"} features={features} />
    </PageShell>
  );
}
