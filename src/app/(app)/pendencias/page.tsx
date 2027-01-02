import type { Metadata } from "next";
import { connection } from "next/server";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { countPendencias, listPendencias } from "@/features/appointments/pendencias";
import { PendenciasLista } from "@/features/appointments/PendenciasLista";
import { listProfessionals } from "@/features/team/core";
import { connectedProfessionalIds } from "@/features/google/server";
import { ownAgendaId } from "@/features/team/permissions";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Pendências" };

export default async function PendenciasPage() {
  await connection();
  const me = await requireTenant();
  const { tenantId } = me;
  const google = await connectedProfessionalIds(tenantId);
  // Profissional: só as pendências dela, e o "Concluir todos" manda só os ids dela; dona/admin: o salão todo
  const own = ownAgendaId(me);
  const { p, pros } = await withTenant(tenantId, async (tx) => ({
    p: await listPendencias(tx, new Date(), google, own),
    pros: await listProfessionals(tx),
  }));
  const total = countPendencias(p);

  return (
    <PageShell back wide={total > 1} title="Pendências" subtitle={total ? `${total} para resolver` : undefined}>
      <PendenciasLista p={p} pros={pros} porProfissional={!own} />
    </PageShell>
  );
}
