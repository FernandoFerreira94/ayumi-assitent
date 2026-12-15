import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { professionals, tenants } from "@/db/schema";
import { getHours } from "@/features/hours/core";
import { listServices } from "@/features/services/core";
import { needsSetup } from "@/features/team/core";
import { setupModeOf } from "@/features/team/profile";
import { ProfessionalSetupFlow } from "@/features/team/setup/ProfessionalSetupFlow";
import { maskPhone } from "@/lib/phone";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Boas-vindas" };

/** Primeiro acesso de quem entrou por convite. Fica fora do layout do app (sem barra de abas), como /primeiro-acesso. */
export default async function BoasVindasPage() {
  const { tenantId, role, professionalId, userEmail } = await requireTenant();
  if (role !== "professional" || !professionalId) redirect("/agenda");
  if (!(await withTenant(tenantId, (tx) => needsSetup(tx, professionalId)))) redirect("/agenda");
  const [[salon], data] = await Promise.all([
    getDb().select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId)),
    withTenant(tenantId, async (tx) => {
      const [me] = await tx
        .select({
          name: professionals.displayName,
          fullName: professionals.fullName,
          birthDate: professionals.birthDate,
          instagram: professionals.instagram,
          phoneE164: professionals.phoneE164,
          email: professionals.email,
          profession: professionals.profession,
          bond: professionals.bond,
          hasPhoto: sql<boolean>`${professionals.photo} is not null`,
          pixKeyType: professionals.pixKeyType,
          payoutMethod: professionals.payoutMethod,
          payoutDetails: professionals.payoutDetails,
          payoutHolder: professionals.payoutHolder,
        })
        .from(professionals)
        .where(eq(professionals.id, professionalId));
      return { me: me!, week: await getHours(tx, professionalId), services: await listServices(tx) };
    }),
  ]);
  const { me, week, services } = data;
  const phone = me.phoneE164 ? maskPhone(me.phoneE164.replace(/^\+55/, "")) : "";
  return (
    <ProfessionalSetupFlow
      salonName={salon?.name ?? "salão"}
      mode={setupModeOf(me.bond)}
      me={{
        id: professionalId,
        name: me.name,
        fullName: me.fullName ?? "",
        birthDate: me.birthDate ?? "",
        instagram: me.instagram,
        phone,
        email: me.email ?? userEmail,
        profession: me.profession,
        hasPhoto: me.hasPhoto,
      }}
      pix={{
        type: me.pixKeyType ?? "phone",
        key: me.payoutMethod === "pix" ? (me.payoutDetails ?? "") : (me.phoneE164 ?? ""),
        holder: me.payoutHolder ?? me.fullName ?? "",
      }}
      week={week}
      services={services.map((s) => ({ id: s.id, name: s.name, durationMin: s.durationMin }))}
    />
  );
}
