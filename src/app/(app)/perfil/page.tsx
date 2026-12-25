import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { TileTitle } from "@/components/ui/Icon";
import { PageShell } from "@/components/ui/PageShell";
import { hasPassword } from "@/features/auth/has-password";
import { PasswordSettings } from "@/features/auth/PasswordRow";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { ProfilePlanCard } from "@/features/billing/ui/ProfilePlanCard";
import { loadPlanView } from "@/features/billing/view";
import { iosStoreRequest } from "@/features/install/server";
import { ShareCard } from "@/features/contacts/ShareCard";
import { shareOf } from "@/features/contacts/share";
import { listProfessionals } from "@/features/team/core";
import { AccountEmail } from "@/features/salon/AccountEmail";
import { AddressCard } from "@/features/salon/AddressCard";
import { maskCep } from "@/features/salon/address";
import { DeleteAccountSheet } from "@/features/salon/DeleteAccountSheet";
import { ExportDataButton } from "@/features/salon/ExportDataButton";
import { MascotPicker } from "@/features/salon/MascotPicker";
import { SalonForm } from "@/features/salon/SalonForm";
import type { Segment } from "@/features/salon/schema";
import { suggestBusinessPhone } from "@/features/salon/whatsapp-phone";
import { maskPhone } from "@/lib/phone";
import { canEditSalon } from "@/features/team/access";
import { can } from "@/features/team/permissions";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Meu perfil" };

/**
 * Meu perfil: a mascote é de cada login; o salão (nome, telefone, endereço, exportar e excluir a conta) só aparece
 * para a dona (`salon.settings`/`salon.delete`). Gerente e profissional veem só o e-mail da
 * conta e a mascote, sem controle que recusa.
 */
export default async function PerfilPage() {
  const { tenantId, userId, role, professionalId, userEmail } = await requireTenant();
  const withPassword = await hasPassword(userId);
  if (!canEditSalon(role)) {
    // Só a profissional de salão com equipe tem o que compartilhar
    const share =
      role === "professional" && professionalId
        ? await withTenant(tenantId, async (tx) =>
            (await listProfessionals(tx)).filter((p) => p.active).length < 2 ? null : shareOf(tx, professionalId),
          )
        : null;
    return (
      <PageShell back title="Meu perfil">
        <div className="grid gap-6">
          <section aria-label="Você" className="glass grid gap-3 rounded-[1.75rem] p-5">
            <TileTitle as="h2" icon="user" tint="lavender">
              Você
            </TileTitle>
            <AccountEmail email={userEmail} />
            <PasswordSettings email={userEmail} hasPassword={withPassword} />
          </section>
          <MascotPicker />
          {share ? (
            <ShareCard
              status={share.status}
              imported={share.importedCount}
              when={
                share.lastImportAt?.toLocaleDateString("pt-BR", {
                  day: "2-digit",
                  month: "2-digit",
                  timeZone: "America/Sao_Paulo",
                }) ?? null
              }
            />
          ) : null}
        </div>
      </PageShell>
    );
  }
  const [t] = await getDb()
    .select({
      name: tenants.name,
      ownerName: tenants.ownerName,
      businessPhone: tenants.businessPhone,
      segments: tenants.segments,
      cep: tenants.addressCep,
      street: tenants.addressStreet,
      number: tenants.addressNumber,
      complement: tenants.addressComplement,
      district: tenants.addressDistrict,
      city: tenants.addressCity,
      state: tenants.addressState,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  // Ainda sem telefone salvo: já vem o do WhatsApp conectado (editável)
  const phone = t?.businessPhone ?? (await suggestBusinessPhone(tenantId));
  // Plano no topo só para quem paga a conta (a dona)
  const plan = can(role, "billing.manage") ? await loadPlanView(tenantId, userEmail) : null;
  return (
    <PageShell back title="Meu perfil">
      <div className="grid gap-6">
        {plan ? <ProfilePlanCard view={plan} iosStore={await iosStoreRequest()} /> : null}
        <MascotPicker />
        <SalonForm
          email={userEmail}
          hasPassword={withPassword}
          initial={{
            name: t?.name ?? "",
            ownerName: t?.ownerName ?? "",
            businessPhone: phone ? maskPhone(phone.replace(/^\+55/, "")) : "",
            phoneFromWhatsapp: !t?.businessPhone && !!phone,
            segments: (t?.segments ?? []) as Segment[],
          }}
        />
        {/* Endereço do estabelecimento: convite do cliente, Google e mensagens ({endereco}/{mapa}). Ajustes só tem atalho. */}
        <section id="endereco" aria-label="Endereço do estabelecimento" className="scroll-mt-6">
          <AddressCard
            initial={{
              cep: maskCep(t?.cep ?? ""),
              street: t?.street ?? "",
              number: t?.number ?? "",
              complement: t?.complement ?? "",
              district: t?.district ?? "",
              city: t?.city ?? "",
              state: t?.state ?? "",
            }}
          />
        </section>
        <ExportDataButton />
        {can(role, "salon.delete") ? <DeleteAccountSheet /> : null}
      </div>
    </PageShell>
  );
}
