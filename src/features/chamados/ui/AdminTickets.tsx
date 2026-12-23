import Link from "next/link";
import { HUMAN_ALERT_REASON } from "@/features/admin/alerts-text";
import { fmtShort } from "@/features/admin/ui/format";
import { agoText } from "@/features/notifications/core";
import { phoneLabel } from "@/lib/phone";
import type { AdminTab, AdminTicket } from "../admin";

const TABS: { tab: AdminTab; label: string; empty: string }[] = [
  { tab: "voce", label: "Precisa de você", empty: "Nenhum chamado esperando você." },
  { tab: "cliente", label: "Com o cliente", empty: "Nenhum chamado esperando o cliente." },
  { tab: "resolvidos", label: "Resolvidos", empty: "Nenhum chamado resolvido ainda." },
];

/** Endereço da fila, com a aba e (opcional) a folha de um chamado aberta. */
export function ticketsHref(tab: AdminTab, number?: number): string {
  const query = new URLSearchParams();
  if (tab !== "voce") query.set("aba", tab);
  if (number) query.set("chamado", String(number));
  return `/admin/suporte${query.size ? `?${query}` : ""}`;
}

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
    <section aria-label="Chamados">
      <nav aria-label="Situação dos chamados" className="mb-3 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.tab}
            href={ticketsHref(t.tab)}
            scroll={false}
            aria-current={t.tab === tab ? "page" : undefined}
            className="flex min-h-11 items-center rounded-full bg-surface px-4 text-sm font-bold text-muted aria-[current=page]:bg-primary aria-[current=page]:text-white"
          >
            {t.tab === "voce" && needsTeam ? `${t.label} ${needsTeam}` : t.label}
          </Link>
        ))}
      </nav>
      {tickets.length === 0 ? (
        <p className="rounded-2xl bg-surface p-6 text-center font-semibold text-muted">
          {TABS.find((t) => t.tab === tab)!.empty}
        </p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface">
          {tickets.map((t) => (
            <li key={t.number}>
              <Link href={ticketsHref(tab, t.number)} scroll={false} className="grid min-h-16 gap-1 px-4 py-3 active:bg-soft">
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
    </section>
  );
}
