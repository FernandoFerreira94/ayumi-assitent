import type { Metadata } from "next";
import { PageShell } from "@/components/ui/PageShell";
import { WhatsAppBody } from "@/features/settings/connection-bodies";
import { canAs } from "@/features/team/permissions";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "WhatsApp" };

/** Ajustes > WhatsApp: conectar o número do salão (por onde saem confirmações e avisos). */
export default async function WhatsAppPage() {
  const me = await requireTenantFor("/ajustes/whatsapp");
  return (
    <PageShell back backDesktop backHref="/ajustes" title="WhatsApp">
      <WhatsAppBody tenantId={me.tenantId} professionalId={me.professionalId} paysPlan={canAs(me, "billing.manage")} />
    </PageShell>
  );
}
