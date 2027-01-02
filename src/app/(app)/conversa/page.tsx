import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageShell } from "@/components/ui/PageShell";
import { Conversa } from "@/features/conversa/Conversa";
import { duetEnabled } from "@/features/duet/flag";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Conversa" };

/** A conversa com a Bubbly. Só nas contas com a casca do Duet; para as outras a tela não existe. */
export default async function ConversaPage() {
  const me = await requireTenant();
  if (!duetEnabled(me.userId)) redirect("/agenda");
  return (
    <PageShell title="Conversa">
      <Conversa dono={`${me.tenantId}:${me.userId}`} role={me.role} />
    </PageShell>
  );
}
