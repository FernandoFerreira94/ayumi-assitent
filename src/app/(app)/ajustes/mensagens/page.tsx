import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { BlocoFolha, Blocos } from "@/components/ui/BlocoFolha";
import { PageShell } from "@/components/ui/PageShell";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { BirthdayOfferCard } from "@/features/clients/BirthdayOfferCard";
import { countBirthdaysInMonth } from "@/features/clients/birthday-data";
import { usesOfficialWhatsApp } from "@/features/whatsapp/official";
import { todayStr } from "@/lib/dates";
import { PackageNudgeCard } from "@/features/wallet/PackageNudgeCard";
import { getMessageSettings } from "@/features/reminders/core";
import { MessagesCenter } from "@/features/reminders/MessagesCenter";
import { AiRepliesForm } from "@/features/salon/AiRepliesForm";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Mensagens para o cliente" };

/**
 * Ajustes > Mensagens: Central de mensagens (liga/desliga e textos do WhatsApp) e a leitura das respostas pela IA.
 * Desktop: lista, editor fixo e celular ao vivo em 3 colunas (por isso `wide`); celular e tablet como antes.
 */
export default async function MensagensPage() {
  const { tenantId } = await requireTenantFor("/ajustes/mensagens");
  const [messages, [salon]] = await Promise.all([
    withTenant(tenantId, (tx) => getMessageSettings(tx)),
    getDb()
      .select({
        name: tenants.name,
        address: tenants.address,
        offerPct: tenants.birthdayOfferPct,
        offerDays: tenants.birthdayOfferDays,
        autoSend: tenants.birthdayAutoSend,
        profileLink: tenants.profileLinkOn,
        packageNudge: tenants.packageNudgeOn,
      })
      .from(tenants).where(eq(tenants.id, tenantId)),
  ]);
  // WhatsApp oficial: textos padrão na tela e o custo do aniversário (o do mês que vem, no calendário de Brasília)
  const official = await usesOfficialWhatsApp(tenantId);
  const nextMonth = (Number(todayStr().slice(5, 7)) % 12) + 1;
  const cost = official
    ? {
        monthLabel: new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(Date.UTC(2024, nextMonth - 1, 1)),
        count: await withTenant(tenantId, (tx) => countBirthdaysInMonth(tx, nextMonth)),
      }
    : null;
  return (
    <PageShell back backDesktop backHref="/ajustes" title="Mensagens" wide>
      <section id="mensagens" aria-label="Mensagens no WhatsApp" className="min-w-0 scroll-mt-6">
        <MessagesCenter
          settings={messages}
          salonName={salon?.name ?? ""}
          address={salon?.address ?? ""}
          official={official}
          extra={
            <Blocos>
              <div id="aniversario" className="scroll-mt-6">
                <BlocoFolha icon="sparkles" tint="pink" nome="Aniversário" estado={salon?.autoSend ? "Parabéns ligado" : "Parabéns manual"}>
                  <BirthdayOfferCard pct={salon?.offerPct ?? null} days={salon?.offerDays ?? 30} autoSend={salon?.autoSend ?? false} profileLink={salon?.profileLink ?? false} cost={cost} />
                </BlocoFolha>
              </div>
              <div id="saldo-pacote" className="scroll-mt-6">
                <BlocoFolha icon="ticket" tint="pink" nome="Saldo do pacote" estado={salon?.packageNudge ? "Aviso ligado" : "Aviso desligado"}>
                  <PackageNudgeCard enabled={salon?.packageNudge ?? false} />
                </BlocoFolha>
              </div>
              <section id="ia" aria-label="Leitura das respostas" className="is-larga scroll-mt-6">
                <AiRepliesForm />
              </section>
            </Blocos>
          }
        />
      </section>
    </PageShell>
  );
}
