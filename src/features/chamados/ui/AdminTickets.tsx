import Link from "next/link";
import { HUMAN_ALERT_REASON } from "@/features/admin/alerts-text";
import { AdminBlock, adminRows } from "@/features/admin/ui/AdminBlock";
import { fmtShort } from "@/features/admin/ui/format";
import { agoText } from "@/features/notifications/core";
import { phoneLabel } from "@/lib/phone";
import type { AdminTab, AdminTicket } from "../admin";
import { AdminTicketTabs } from "./AdminTicketTabs";
import { TABS, ticketsHref } from "./ticket-tabs";

export { ticketsHref };

/** Salão (ou o telefone de quem não tem conta) e o motivo, como na linha e na folha. */
export function ticketContext(t: AdminTicket): string {
  const who = t.salonName ?? (phoneLabel(t.phone) || "sem conta");
  return `#${t.number} · ${who} · ${t.reason ? HUMAN_ALERT_REASON[t.reason] : "aberto pelo app"}`;
}

/** Fila de chamados do /admin: três abas e a lista. */
export function AdminTickets({
  tab,
  needsTeam,
  tickets,
  now,
}: {
  tab: AdminTab;
  needsTeam: number;
  tickets: AdminTicket[];
  now: Date;
}) {
  return (
    <AdminBlock id="chamados" title="Chamados" icon="chat" tint="green">
      <AdminTicketTabs current={tab} needsTeam={needsTeam} />
      {tickets.length === 0 ? (
        <p className="p-6 text-center font-semibold text-muted">
          {TABS.find((t) => t.tab === tab)!.empty}
        </p>
      ) : (
        <ul className={adminRows}>
          {tickets.map((t) => (
            <li key={t.number}>
              <Link href={ticketsHref(tab, t.number)} scroll={false} className="grid min-h-16 grid-cols-1 gap-1 px-4 py-3 active:bg-soft">
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate font-bold">{t.title}</span>
                  {/* Sem ninguém esperando, a data de abertura: "há" seria lido como espera */}
                  <span className="shrink-0 text-xs font-semibold text-muted">
                    {t.waitingSince ? agoText(t.waitingSince.toISOString(), now) : fmtShort(t.createdAt)}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-muted">{ticketContext(t)}</span>
                  {t.unsent ? (
                    <span className="shrink-0 rounded-full bg-fail-bg px-2 py-0.5 text-xs font-bold text-fail">aviso não saiu</span>
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AdminBlock>
  );
}
