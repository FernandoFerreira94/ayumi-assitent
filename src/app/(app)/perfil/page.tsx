import type { Metadata } from "next";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { hasPassword } from "@/features/auth/has-password";
import { ShareCard } from "@/features/contacts/ShareCard";
import { shareOf } from "@/features/contacts/share";
import { AddressHashRedirect } from "@/features/salon/AddressHashRedirect";
import { DeleteAccountSheet } from "@/features/salon/DeleteAccountSheet";
import { loadProfileCard } from "@/features/salon/profile-card-server";
import { ProfileHeader } from "@/features/salon/ProfileHeader";
import { ProfileRows } from "@/features/salon/ProfileRows";
import { VisitCard } from "@/features/salon/VisitCard";
import { canEditSalon } from "@/features/team/access";
import { listProfessionals } from "@/features/team/core";
import { can } from "@/features/team/permissions";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Meu perfil" };

/**
 * Meu perfil: a pessoa, o mascote e o cartão de visita do estabelecimento. Os dados dele se editam só em
 * Ajustes > Estabelecimento. Nome, baixar e excluir a conta são do responsável (`salon.settings`/`salon.delete`).
 */
export default async function PerfilPage() {
  const { tenantId, userId, userName, role, professionalId, userEmail } = await requireTenant();
  const owner = canEditSalon(role);
  const [withPassword, card, share] = await Promise.all([
    hasPassword(userId),
    loadProfileCard(tenantId),
    // Só a profissional de salão com equipe tem o que compartilhar
    role === "professional" && professionalId
      ? withTenant(tenantId, async (tx) =>
          (await listProfessionals(tx)).filter((p) => p.active).length < 2 ? null : shareOf(tx, professionalId),
        )
      : null,
  ]);
  const name = (owner ? card.ownerName : null) || userName || "Você";

  return (
    <PageShell back wide title="Meu perfil">
      <AddressHashRedirect />
      <div className="mx-auto grid w-full max-w-[1000px] gap-5">
        <ProfileHeader name={name} studio={card.name} />
        <div className="grid items-start gap-5 md:grid-cols-2 md:gap-9">
          <div className="grid min-w-0 gap-5">
            <VisitCard card={card} canEdit={owner} />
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
          <div className="grid min-w-0 gap-4">
            <ProfileRows email={userEmail} hasPassword={withPassword} ownerName={card.ownerName ?? ""} owner={owner} />
            {can(role, "salon.delete") ? <DeleteAccountSheet /> : null}
          </div>
        </div>
      </div>
    </PageShell>
  );
}
