import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { PageShell } from "@/components/ui/PageShell";
import { getDb } from "@/db/client";
import { tenants } from "@/db/schema";
import { AddressCard } from "@/features/salon/AddressCard";
import { maskCep } from "@/features/salon/address";
import { EstablishmentForm } from "@/features/salon/EstablishmentForm";
import type { Segment } from "@/features/salon/schema";
import { suggestBusinessPhone } from "@/features/salon/whatsapp-phone";
import { maskPhone } from "@/lib/phone";
import { requireTenantFor } from "@/lib/tenant";

export const metadata: Metadata = { title: "Estabelecimento" };

/** Ajustes > Estabelecimento (só o responsável): nome, telefone comercial, segmentos e endereço. */
export default async function EstabelecimentoPage() {
  const { tenantId } = await requireTenantFor("/ajustes/estabelecimento");
  const [t] = await getDb()
    .select({
      name: tenants.name,
      businessPhone: tenants.businessPhone,
      segments: tenants.segments,
      instagram: tenants.instagram,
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
  return (
    <PageShell back title="Estabelecimento">
      <div className="grid gap-6">
        <EstablishmentForm
          initial={{
            name: t?.name ?? "",
            businessPhone: phone ? maskPhone(phone.replace(/^\+55/, "")) : "",
            phoneFromWhatsapp: !t?.businessPhone && !!phone,
            segments: (t?.segments ?? []) as Segment[],
            instagram: t?.instagram?.replace(/^@/, "") ?? "",
          }}
        />
        {/* Endereço: convite do cliente, Google e mensagens ({endereco}/{mapa}) */}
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
      </div>
    </PageShell>
  );
}
