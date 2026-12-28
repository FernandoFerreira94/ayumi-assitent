import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { TileTitle } from "@/components/ui/Icon";
import { PageShell } from "@/components/ui/PageShell";
import { hasPassword } from "@/features/auth/has-password";
import { PasswordSettings } from "@/features/auth/PasswordRow";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { ShareCard } from "@/features/contacts/ShareCard";
import { shareOf } from "@/features/contacts/share";
import { listProfessionals } from "@/features/team/core";
import { AccountEmail } from "@/features/salon/AccountEmail";
import { AddressHashRedirect } from "@/features/salon/AddressHashRedirect";
import { DeleteAccountSheet } from "@/features/salon/DeleteAccountSheet";
import { ExportDataButton } from "@/features/salon/ExportDataButton";
import { MascotPicker } from "@/features/salon/MascotPicker";
import { PersonForm } from "@/features/salon/PersonForm";
import { canEditSalon } from "@/features/team/access";
import { can } from "@/features/team/permissions";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Meu perfil" };

/**
 * Meu perfil: a pessoa e o mascote, que são de cada login. Exportar e excluir a conta só para o responsável
 * (`salon.settings`/`salon.delete`). Os dados do estabelecimento ficam em Ajustes > Estabelecimento.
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
  const [t] = await getDb().select({ ownerName: tenants.ownerName }).from(tenants).where(eq(tenants.id, tenantId));
  return (
    <PageShell back title="Meu perfil">
      <AddressHashRedirect />
      <div className="grid gap-6">
        <PersonForm email={userEmail} hasPassword={withPassword} ownerName={t?.ownerName ?? ""} />
        <MascotPicker />
        <ExportDataButton />
        {can(role, "salon.delete") ? <DeleteAccountSheet /> : null}
      </div>
    </PageShell>
  );
}
