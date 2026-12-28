import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { AdminShell } from "@/features/admin/ui/AdminShell";
import { listLeads } from "@/features/comandos-dono/leads";
import { getOwner } from "@/features/comandos-dono/owner";
import { LeadList } from "@/features/comandos-dono/ui/LeadList";
import { OwnerPhoneForm } from "@/features/comandos-dono/ui/OwnerPhoneForm";
import { countNeedsTeam, getAdminTicket, latestTicketOfSalon, listAdminTickets, type AdminTab } from "@/features/chamados/admin";
import { AdminTicketSheet } from "@/features/chamados/ui/AdminTicketSheet";
import { AdminTickets, ticketsHref } from "@/features/chamados/ui/AdminTickets";
import { getSupportPhone, getTicketAgentSince } from "@/features/support/contact";
import { supportWhatsappStatus } from "@/features/suporte-ia/admin-actions";
import { listHumanConversations } from "@/features/suporte-ia/human-conversations";
import { HumanConversations } from "@/features/suporte-ia/ui/HumanConversations";
import { SupportWhatsAppCard, type SupportWaInitial } from "@/features/suporte-ia/ui/SupportWhatsAppCard";
import { SupportPhoneForm } from "@/features/support/ui/SupportPhoneForm";
import { isUuid } from "@/lib/uuid";

export const metadata: Metadata = { title: "Suporte" };

/** Suporte: a fila de chamados. ?aba= troca a lista e ?chamado=N abre o chamado ao lado. */
export default async function AdminSupportPage({ searchParams }: PageProps<"/admin/suporte">) {
  const { userId } = await requireAdmin();
  const sp = await searchParams;
  const tab: AdminTab = sp.aba === "cliente" || sp.aba === "resolvidos" ? sp.aba : "voce";
  const number = typeof sp.chamado === "string" && /^\d{1,12}$/.test(sp.chamado) ? Number(sp.chamado) : null;
  // Push antigo, já entregue, aponta para a conversa do salão
  if (!number && isUuid(sp.salao)) {
    const latest = await latestTicketOfSalon(sp.salao);
    if (latest) redirect(ticketsHref("voce", latest));
  }
  const [tickets, needsTeam, ticket, supportPhone, waStatus, humanConversations, owner, leads] = await Promise.all([
    listAdminTickets(tab),
    countNeedsTeam(),
    number ? getAdminTicket(number) : null,
    getSupportPhone(),
    supportWhatsappStatus(),
    listHumanConversations(new Date()).catch(() => []),
    getOwner(),
    listLeads().catch(() => []),
  ]);
  // Evolution fora do ar: o cartão abre como "desconectado" em vez de derrubar a página
  const wa: SupportWaInitial = waStatus.ok
    ? waStatus.data
    : { state: "none", agentEnabled: false, phone: supportPhone, ticketAgentOn: (await getTicketAgentSince()) !== null };
  await logAdminAccess({ userId, action: "view_support", target: ticket?.tenantId ?? undefined });
  const waDown = "state" in wa && wa.state !== "open";

  return (
    <AdminShell
      title="Suporte"
      icon="chat"
      tint="green"
      subtitle={
        needsTeam ? (
          <>
            <strong className="font-brand text-base text-wait">{needsTeam}</strong>{" "}
            {needsTeam === 1 ? "chamado espera você" : "chamados esperam você"}
          </>
        ) : (
          <span className="inline-flex items-center gap-1 text-ok">
            <Icon name="checkCircle" size={15} /> Tudo respondido
          </span>
        )
      }
    >
      {waDown ? (
        <a
          href="#whatsapp-suporte"
          className="mb-4 flex min-h-11 items-center gap-3 rounded-2xl bg-fail-bg px-4 py-3 text-sm font-bold text-fail"
        >
          <Icon name="alert" size={20} className="shrink-0" />
          O WhatsApp de suporte está sem conexão e a Bubbly não está respondendo. Toque para conectar.
        </a>
      ) : null}
      {/* Trabalho do dia de um lado, configuração do outro */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <AdminTickets tab={tab} needsTeam={needsTeam} tickets={tickets} now={new Date()} />
          <HumanConversations items={humanConversations} />
          <LeadList leads={leads} />
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-4">
          {/* A chave do agente fica fora do key: ligar não pode apagar o código de pareamento na tela */}
          <SupportWhatsAppCard key={JSON.stringify({ ...wa, ticketAgentOn: undefined })} initial={wa} />
          <SupportPhoneForm key={supportPhone} current={supportPhone} />
          <OwnerPhoneForm key={owner?.phone ?? ""} current={owner?.phone ?? null} />
        </div>
      </div>
      <AdminTicketSheet ticket={ticket} closeHref={ticketsHref(tab)} />
    </AdminShell>
  );
}
