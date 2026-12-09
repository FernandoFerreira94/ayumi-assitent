import type { Metadata } from "next";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { loadPublicSettings } from "@/features/public-booking/settings";
import { SettingsSheet } from "@/features/public-booking/SettingsSheet";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Agendamento online" };

/** Ajustes > Agendamento online: o link `/s/<nome>` por onde o cliente marca sozinho. A edição é numa folha. */
export default async function AgendamentoPage() {
  const { tenantId } = await requireTenant();
  const settings = await withTenant(tenantId, (tx) => loadPublicSettings(tx, tenantId));
  return (
    <PageShell back backDesktop backHref="/ajustes" title="Agendamento online">
      <section id="agendamento" aria-label="Agendamento online" className="scroll-mt-6">
        <SettingsSheet settings={settings} />
      </section>
    </PageShell>
  );
}
