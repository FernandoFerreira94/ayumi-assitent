import "server-only";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { getDb, withTenant } from "@/db/client";
import { professionals, tenants } from "@/db/schema";
import { getFeatures } from "@/features/salon/features";
import { SalonCalendarChoice } from "@/features/salon/SalonCalendarChoice";
import { isNativeShell } from "@/features/install/platform";
import { IphoneCalendarCard } from "@/features/calendar-feed/IphoneCalendarCard";
import { listIcloudCalendars } from "@/features/calendar-feed/icloud-server";
import { GoogleCard } from "@/features/google/GoogleCard";
import { isGoogleConnected } from "@/features/google/server";
import { calendarSettings } from "@/features/calendar-feed/server";
import { calendarProfessionalId } from "@/features/team/professional-server";
import { LocationToggle } from "@/features/owner-notices/LocationToggle";
import { PushToggle } from "@/features/push/PushToggle";
import { shellStatus } from "@/features/shell/status";
import { groupsBrief } from "@/features/reminders/center";
import { getMessageSettings } from "@/features/reminders/core";
import { OfficialCard } from "@/features/whatsapp/OfficialCard";
import { loadOfficialView, usesOfficialWhatsApp } from "@/features/whatsapp/official";
import { UsageSection } from "@/features/whatsapp/UsageSection";
import { loadUsageView } from "@/features/whatsapp/usage-view";
import { WhatsAppCard } from "@/features/whatsapp/WhatsAppCard";
import { maskPhone } from "@/lib/phone";
import { getSession } from "@/lib/session";

/**
 * Miolo de cada conexão de Ajustes. O mesmo cartão aparece na tela da seção (`/ajustes/whatsapp`…) e dentro do
 * acordeão de Conexões na lista: um lugar só, sem duas versões do fluxo de conectar.
 */

/** `paysPlan`: só a dona compra mensagens e abre o plano. */
export async function WhatsAppBody({
  tenantId,
  professionalId,
  paysPlan,
}: {
  tenantId: string;
  professionalId: string | null;
  paysPlan: boolean;
}) {
  // Plano Empresa: API oficial da Meta no lugar do QR code
  if (await usesOfficialWhatsApp(tenantId)) {
    const view = await loadOfficialView(tenantId);
    // Saldo só existe quando a Bubbly paga o envio: os outros salões não ganham consulta nova
    const usage = view.paidByBubbly
      ? await loadUsageView(tenantId, { paysPlan, native: isNativeShell((await headers()).get("user-agent") ?? "") })
      : null;
    return (
      <section id="whatsapp" aria-label="WhatsApp" /* i18n-ok: marca */ className="grid scroll-mt-6 gap-4">
        {usage ? <UsageSection view={usage} paysPlan={paysPlan} /> : null}
        <OfficialCard view={view} stopped={!!usage && !usage.paused && usage.level === "stop"} />
      </section>
    );
  }
  const [{ whatsapp }, [t], messages] = await Promise.all([
    shellStatus(tenantId, professionalId),
    getDb().select({ phone: tenants.businessPhone }).from(tenants).where(eq(tenants.id, tenantId)),
    withTenant(tenantId, (tx) => getMessageSettings(tx)),
  ]);
  // Telefone do Meu perfil (E.164) vem como sugestão no campo do número ao conectar
  const profilePhone = t?.phone ? maskPhone(t.phone.replace(/^\+55/, "")) : "";
  return (
    <section id="whatsapp" aria-label="WhatsApp" /* i18n-ok: marca */ className="scroll-mt-6">
      <WhatsAppCard initial={whatsapp} profilePhone={profilePhone} messages={groupsBrief(messages)} />
    </section>
  );
}

/**
 * Google e Calendário do iPhone são da profissional do login (`professionalId`; owner/admin sem profissional
 * ligada: a padrão do salão). O iCloud e a linha de status do Google continuam do salão; o iCloud ("Trazer do
 * iPhone") só aparece para quem mexe nos ajustes do salão (`salonSettings`, a dona).
 */
export async function CalendarsBody({
  tenantId,
  professionalId,
  salonSettings = true,
  googleResult,
  googleError,
}: {
  tenantId: string;
  professionalId: string | null;
  salonSettings?: boolean;
  googleResult?: unknown;
  googleError?: unknown;
}) {
  const t = await getTranslations("ajustes");
  const [google, session, [sync], salon] = await Promise.all([
    calendarProfessionalId({ tenantId, professionalId }).then(isGoogleConnected),
    getSession(),
    getDb()
      .select({ at: tenants.googleSyncedAt, count: tenants.googleEventCount, error: tenants.googleSyncError })
      .from(tenants)
      .where(eq(tenants.id, tenantId)),
    // Calendário do salão (Task 9): a escolha só aparece para a dona com equipe (2+ profissionais ativas)
    salonSettings
      ? withTenant(tenantId, async (tx) => ({
          team:
            (await tx.select({ id: professionals.id }).from(professionals).where(eq(professionals.active, true)))
              .length > 1,
          all: (await getFeatures(tx)).ownerCalendarAll,
        }))
      : null,
  ]);
  return (
    <>
      <section id="google" aria-label={t("conexao.google")} className="scroll-mt-6">
        <GoogleCard
          connected={google}
          failed={googleResult === "erro" || !!googleError}
          errorCode={typeof googleError === "string" ? googleError.slice(0, 60) : undefined}
          email={session?.user.email}
          status={sync ? { syncedAt: sync.at?.toISOString() ?? null, count: sync.count, error: sync.error } : undefined}
        />
      </section>
      {salon?.team ? <SalonCalendarChoice all={salon.all} /> : null}
      <IphoneCalendarBody tenantId={tenantId} professionalId={professionalId} google={google} icloud={salonSettings} />
    </>
  );
}

/**
 * Cartão do Calendário do iPhone (também usado na entrada de primeiro acesso). `icloud` falso: sem a direção
 * "Trazer do iPhone" (o iCloud é do salão) e os calendários do iCloud nem são consultados.
 */
export async function IphoneCalendarBody({
  tenantId,
  professionalId,
  google,
  icloud: withIcloud = true,
}: {
  tenantId: string;
  professionalId: string | null;
  google: boolean;
  icloud?: boolean;
}) {
  const t = await getTranslations("ajustes");
  const [link, icloud] = await Promise.all([
    calendarProfessionalId({ tenantId, professionalId }).then((id) => calendarSettings(tenantId, id)),
    withIcloud ? listIcloudCalendars(tenantId) : [],
  ]);
  return (
    <section id="iphone" aria-label={t("conexao.iphone")} className="scroll-mt-6">
      <IphoneCalendarCard
        enabled={link.feedOn}
        hideNames={link.hideNames}
        subscribed={link.subscribed}
        googleConnected={google}
        icloudCalendars={icloud}
        icloud={withIcloud}
      />
    </section>
  );
}

/** `salonSettings` falso (gerente, profissional): sem a localização do salão, só os avisos deste aparelho. */
export async function NotificationsBody({
  tenantId,
  salonSettings = true,
}: {
  tenantId: string;
  salonSettings?: boolean;
}) {
  const t = await getTranslations("ajustes");
  const [salon] = await getDb()
    .select({ city: tenants.city, state: tenants.state, locationSource: tenants.locationSource })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  return (
    <>
      <section id="avisos-celular" aria-label={t("conexao.notificacao")} className="scroll-mt-6">
        <PushToggle
          publicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null}
          nativeReady={{
            android: !!process.env.FCM_SERVICE_ACCOUNT,
            ios: !!(process.env.APNS_KEY && process.env.APNS_KEY_ID && process.env.APPLE_TEAM_ID),
          }}
        />
      </section>
      {salonSettings ? (
        <section id="localizacao" aria-label={t("conexao.localizacao")} className="scroll-mt-6">
          <LocationToggle
            source={salon?.locationSource ?? null}
            city={salon?.city ?? null}
            state={salon?.state ?? null}
          />
        </section>
      ) : null}
    </>
  );
}
