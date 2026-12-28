import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageShell } from "@/components/ui/PageShell";
import { AgentIntro } from "@/features/agenda-ia/ui/AgentIntro";
import { AgentScreen } from "@/features/agenda-ia/ui/AgentScreen";
import { loadAgentView } from "@/features/agenda-ia/view";
import { iosStoreRequest } from "@/features/install/server";
import { canAs } from "@/features/team/permissions";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Agenda automática" };

/** Ajustes > Agenda automática: a IA que agenda pelo WhatsApp. Quem não pode ter o pacote volta a Ajustes. */
export default async function AgendaAutomaticaPage() {
  const me = await requireTenantFor("/ajustes/agenda-automatica");
  if (!canAs(me, "salon.settings")) redirect("/ajustes");
  const view = await loadAgentView(me.tenantId);
  if (view.access === "none" || (view.access === "locked" && !view.onSale)) redirect("/ajustes");
  return (
    <PageShell back backDesktop backHref="/ajustes" title="Agenda automática">
      {view.access === "ready" ? <AgentScreen view={view} /> : <AgentIntro iosStore={await iosStoreRequest()} />}
    </PageShell>
  );
}
