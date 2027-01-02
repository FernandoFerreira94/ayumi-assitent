import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { languagesEnabled } from "@/i18n/flag";
import type { Locale } from "@/i18n/locales";
import { PageShell } from "@/components/ui/PageShell";
import { InstallGuide } from "@/features/install/InstallGuide";
import { iosStoreRequest } from "@/features/install/server";
import { CalendarsBody, NotificationsBody, WhatsAppBody } from "@/features/settings/connection-bodies";
import { AjustesAbas } from "@/features/settings/AjustesAbas";
import { LaunchNotice } from "@/features/launch/LaunchNotice";
import { LockCard } from "@/features/native/LockCard";
import { LegacyHashRedirect } from "@/features/settings/LegacyHashRedirect";
import { loadSettingsSummary } from "@/features/settings/summary";
import { canEditSalon } from "@/features/team/access";
import { can } from "@/features/team/permissions";
import { ReplayTourButton } from "@/features/tour/ReplayTourButton";
import { UpdateButton } from "@/features/update/UpdateButton";
import { PRIVACY_URL, TERMS_URL } from "@/lib/legal";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Ajustes" };

/**
 * Ajustes em abas (Conexões, Atendimento, Conta): cada linha diz o estado e abre a sua seção; as conexões abrem ali
 * mesmo. O que falta resolver fica no topo. "Este aparelho" mora no fim da aba Conta.
 */
export default async function AjustesPage() {
  const { tenantId, professionalId, role, userId } = await requireTenant();
  const iosStore = await iosStoreRequest();
  const groups = await loadSettingsSummary(tenantId, professionalId, role, userId, iosStore);
  const t = await getTranslations("ajustes");
  const language = languagesEnabled(userId) ? ((await getLocale()) as Locale) : undefined;

  return (
    <PageShell back title={t("titulo")} wide>
      <LegacyHashRedirect />
      <div className="mx-auto max-w-[720px]">
        <LaunchNotice className="mb-4" iosStore={iosStore} />
        <AjustesAbas
          groups={groups}
          language={language}
          bodies={{
            whatsapp: <WhatsAppBody tenantId={tenantId} professionalId={professionalId} paysPlan={can(role, "billing.manage")} />,
            calendarios: (
              <CalendarsBody tenantId={tenantId} professionalId={professionalId} salonSettings={canEditSalon(role)} />
            ),
            notificacoes: <NotificationsBody tenantId={tenantId} salonSettings={canEditSalon(role)} />,
          }}
          device={
            <>
              <UpdateButton />
              <LockCard />
              <ReplayTourButton />
              <div className="pt-3">
                <InstallGuide />
              </div>
              {/* Mesmo rodapé do login; abre o site público em outra aba para não sair do app. */}
              <nav aria-label={t("legal.rotulo")} className="flex justify-center gap-5 pt-2 text-xs font-semibold text-muted">
                <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer" className="min-h-11 content-center">
                  {t("legal.privacidade")}
                </a>
                <a href={TERMS_URL} target="_blank" rel="noopener noreferrer" className="min-h-11 content-center">
                  {t("legal.termos")}
                </a>
              </nav>
            </>
          }
        />
      </div>
    </PageShell>
  );
}
