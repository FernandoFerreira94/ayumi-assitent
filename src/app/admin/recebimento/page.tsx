import type { Metadata } from "next";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { AdminShell } from "@/features/admin/ui/AdminShell";
import { ReceiverPanel } from "@/features/admin/ui/ReceiverPanel";
import { billingOAuthEnabled, loadReceiverView } from "@/features/billing/receiver";
import { isReceiverFlash } from "@/features/billing/receiver-urls";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Recebimento" };

// Data sempre no fuso do Brasil (UTC-3), como o resto do app
const day = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const dayHour = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

export default async function AdminReceiverPage({ searchParams }: { searchParams: Promise<{ mp?: string }> }) {
  const { userId } = await requireAdmin();
  const { mp } = await searchParams;
  await logAdminAccess({ userId, action: "view_receiver" });
  const v = await loadReceiverView();
  return (
    <AdminShell title="Recebimento" subtitle="Conta que recebe as assinaturas" icon="coins" tint="teal">
      <ReceiverPanel
        flash={isReceiverFlash(mp) ? mp : null}
        view={{
          status: v.status,
          displayName: v.displayName,
          hint: v.hint,
          connectedAt: v.connectedAt ? day.format(v.connectedAt) : null,
          lastPaymentAt: v.lastPaymentAt ? dayHour.format(v.lastPaymentAt) : null,
          cards: v.cards,
          pix: v.pix,
          canConnect: billingOAuthEnabled(),
          hasAuthenticator: !!(await requireSession()).user.twoFactorEnabled,
        }}
      />
    </AdminShell>
  );
}
