import type { Metadata } from "next";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { glassEnabled } from "@/features/glass/flag";
import { isMpFlash } from "@/features/payments/urls";
import { LinkGlassProvider } from "@/features/public-booking/LinkGlass";
import { OnlineCard } from "@/features/public-booking/OnlineCard";
import { OnlineScreen } from "@/features/public-booking/online/OnlineScreen";
import { loadOnlineView } from "@/features/public-booking/online-view";
import { loadPublicSettings } from "@/features/public-booking/settings";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Agendamento online" };

/**
 * Ajustes > Agendamento online: o link `/s/<nome>` por onde o cliente marca sozinho. Com a chave do vidro é uma
 * tela só, em que cada ajuste salva sozinho; sem ela, o cartão com a folha "Como funciona".
 */
export default async function AgendamentoPage({ searchParams }: { searchParams: Promise<{ mp?: string }> }) {
  const { tenantId, userId } = await requireTenantFor("/ajustes/agendamento");
  const glass = glassEnabled(userId);
  if (glass) {
    const { mp } = await searchParams;
    const view = await withTenant(tenantId, (tx) => loadOnlineView(tx, tenantId));
    return (
      <PageShell back backDesktop backHref="/ajustes" title="Agendamento online" wide>
        <section id="agendamento" aria-label="Agendamento online" className="scroll-mt-6">
          <LinkGlassProvider value>
            <OnlineScreen view={view} flash={isMpFlash(mp) ? mp : null} />
          </LinkGlassProvider>
        </section>
      </PageShell>
    );
  }
  const settings = await withTenant(tenantId, (tx) => loadPublicSettings(tx, tenantId));
  return (
    <PageShell back backDesktop backHref="/ajustes" title="Agendamento online">
      <section id="agendamento" aria-label="Agendamento online" className="scroll-mt-6">
        <OnlineCard settings={settings} />
      </section>
    </PageShell>
  );
}
