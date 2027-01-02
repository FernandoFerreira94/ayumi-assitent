import { canAs } from "@/features/team/permissions";
import type { Metadata } from "next";
import { eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { MascotSync } from "@/components/brand/MascotSync";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { waConnectedSql } from "@/features/messaging/provider";
import { IphoneCalendarBody } from "@/features/settings/connection-bodies";
import { isGoogleCalendarConnected } from "@/features/google/server";
import { calendarProfessionalId } from "@/features/team/professional-server";
import { GlassSync } from "@/features/glass/GlassSync";
import { glassEnabled, glassPreview } from "@/features/glass/flag";
import { PassagemEntrada } from "@/components/entrada/PassagemEntrada";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { LocaleSync } from "@/i18n/LocaleSync";
import { languagesEnabled, syncTarget } from "@/i18n/flag";
import { EntryFlow } from "@/features/onboarding/EntryFlow";
import { getMessageSettings } from "@/features/reminders/core";
import { entryHours, entryStatus } from "@/features/onboarding/server";
import { listProfessionals } from "@/features/team/core";
import { continuesToHours, shouldEnterEntry, startEntryAt } from "@/features/onboarding/profile";
import { maskCep } from "@/features/salon/address";
import { splitOwnerName } from "@/features/salon/owner-name";
import { firstName } from "@/lib/names";
import type { Segment } from "@/features/salon/schema";
import { suggestBusinessPhone } from "@/features/salon/whatsapp-phone";
import { maskPhone } from "@/lib/phone";
import { canEditSalon } from "@/features/team/access";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Primeiro acesso" };

/**
 * Entrada de primeiro acesso: Seu assistente → Você → Seu estabelecimento → Horários → Mensagens → Avisos → Agenda → Localização →
 * O que o Bubbly faz → Tudo pronto.
 * Fica fora do layout do app (sem barra de abas). Contas antigas com perfil incompleto só veem Você e Seu estabelecimento.
 * `?etapa=agenda` é a volta do Google.
 */
export default async function PrimeiroAcessoPage({ searchParams }: PageProps<"/primeiro-acesso">) {
  const { userId, userName, tenantId, professionalId, role } = await requireTenant();
  const status = await entryStatus(userId);
  if (!shouldEnterEntry(status.onboardingPending, status.profileComplete)) redirect("/agenda");
  const { etapa } = await searchParams;
  const isProfessional = role === "professional" && !!professionalId;
  const [googleConnected, week, messages, [salon], soloSalon] = await Promise.all([
    calendarProfessionalId({ tenantId, professionalId }).then(isGoogleCalendarConnected),
    entryHours(tenantId),
    withTenant(tenantId, (tx) => getMessageSettings(tx)),
    getDb()
      .select({
        name: tenants.name,
        ownerName: tenants.ownerName,
        businessPhone: tenants.businessPhone,
        connected: sql<boolean>`${waConnectedSql}`,
        fullAddress: tenants.address,
        segments: tenants.segments,
        locationSource: tenants.locationSource,
        holidaysOff: tenants.holidaysOff,
        cep: tenants.addressCep,
        street: tenants.addressStreet,
        number: tenants.addressNumber,
        complement: tenants.addressComplement,
        district: tenants.addressDistrict,
        city: tenants.addressCity,
        state: tenants.addressState,
      })
      .from(tenants)
      .where(eq(tenants.id, tenantId)),
    isProfessional
      ? withTenant(tenantId, async (tx) => (await listProfessionals(tx)).filter((p) => p.active).length < 2)
      : Promise.resolve(true),
  ]);
  const phone = salon?.businessPhone ?? (await suggestBusinessPhone(tenantId));
  const fromOwner = splitOwnerName(salon?.ownerName);
  const fromGoogle = splitOwnerName(userName);
  const person = {
    firstName: fromOwner.first || fromGoogle.first,
    lastName: fromOwner.first ? fromOwner.last : fromGoogle.last,
  };
  const backFromGoogle = etapa === "agenda";
  const newAccount = continuesToHours(status.onboardingPending);
  const canPickLanguage = newAccount && languagesEnabled(userId);
  const locale = syncTarget(status.locale, languagesEnabled(userId), newAccount);
  return (
    <LocaleProvider>
      <GlassSync on={glassEnabled(userId)} preview={glassPreview(userId)} />
      {/* O aparelho pode guardar o mascote de outra conta, ou nenhum: vale o que está salvo nesta */}
      <MascotSync value={status.mascot} />
      {locale ? <LocaleSync value={locale} /> : null}
      <PassagemEntrada />
      <EntryFlow
        resumeKey={userId}
        firstName={firstName(salon?.ownerName) || firstName(userName)}
        person={person}
        salon={{
          name: salon?.name ?? "",
          businessPhone: phone ? maskPhone(phone.replace(/^\+55/, "")) : "",
          phoneFromWhatsapp: !salon?.businessPhone && !!phone,
          segments: (salon?.segments ?? []) as Segment[],
        }}
        address={{
          cep: maskCep(salon?.cep ?? ""),
          street: salon?.street ?? "",
          number: salon?.number ?? "",
          complement: salon?.complement ?? "",
          district: salon?.district ?? "",
          city: salon?.city ?? "",
          state: salon?.state ?? "",
        }}
        profileComplete={status.profileComplete}
        onboardingPending={status.onboardingPending}
        holidaysOff={canAs({ role, professionalId }, "salon.settings") ? (salon?.holidaysOff ?? true) : null}
        initialWeek={week}
        messages={messages}
        messageAddress={salon?.fullAddress ?? ""}
        whatsappOn={!!salon?.connected}
        googleConnected={googleConnected}
        locationOn={salon?.locationSource === "device"}
        publicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null}
        startAt={startEntryAt({ backFromGoogle, newAccount, canPickLanguage })}
        canPickLanguage={canPickLanguage}
        savedLocale={status.locale}
        isProfessional={isProfessional}
        soloSalon={soloSalon}
        googleFailed={backFromGoogle && !googleConnected}
        iphoneCard={
          <IphoneCalendarBody
            tenantId={tenantId}
            professionalId={professionalId}
            google={googleConnected}
            icloud={canEditSalon(role)}
          />
        }
      />
    </LocaleProvider>
  );
}
