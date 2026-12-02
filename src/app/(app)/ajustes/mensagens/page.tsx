import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { PageShell } from "@/components/ui/PageShell";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { getMessageSettings } from "@/features/reminders/core";
import { MessagesCenter } from "@/features/reminders/MessagesCenter";
import { AiRepliesForm } from "@/features/salon/AiRepliesForm";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Mensagens para a cliente" };

/** Ajustes > Mensagens: Central de mensagens (liga/desliga e textos do WhatsApp) e a leitura das respostas pela IA. */
export default async function MensagensPage() {
  const { tenantId } = await requireTenantFor("/ajustes/mensagens");
  const [messages, [salon]] = await Promise.all([
    withTenant(tenantId, (tx) => getMessageSettings(tx)),
    getDb().select({ name: tenants.name, address: tenants.address }).from(tenants).where(eq(tenants.id, tenantId)),
  ]);
  return (
    <PageShell back backDesktop backHref="/ajustes" title="Mensagens">
      <div className="grid min-w-0 gap-3">
        <section id="mensagens" aria-label="Mensagens no WhatsApp" className="scroll-mt-6">
          <MessagesCenter settings={messages} salonName={salon?.name ?? ""} address={salon?.address ?? ""} />
        </section>
        <section id="ia" aria-label="Leitura das respostas" className="scroll-mt-6">
          <AiRepliesForm />
        </section>
      </div>
    </PageShell>
  );
}
