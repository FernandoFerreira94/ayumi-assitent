// src/components/nav/SideNav.tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import type { Role } from "@/features/team/permissions";
import { NAV_ICONS } from "./nav-icons";
import type { WhatsAppState } from "@/features/shell/status";
import { ADMIN_NAV_ITEM, isNavActive, navFor, type NavEntry, type NavIconKey } from "./nav-items";
import { SideNavBrand } from "./SideNavBrand";
import { SideNavProfile } from "./SideNavProfile";
import { useNavIndicator } from "./useNavIndicator";

function NavIcon({ name }: { name: NavIconKey }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="sidenav-icon"
    >
      {NAV_ICONS[name]}
    </svg>
  );
}

/**
 * Navegação do tablet e do desktop: um painel de vidro arredondado, solto da borda. De 768 a 1279 px é um trilho de
 * ícones (76 px; o nome fica no title e no leitor de tela); a partir de 1280 px mostra os nomes (248 px).
 * As telas vêm em categorias (`navFor`: papel e tamanho da equipe) com título; no trilho o título vira um tracinho.
 * Só a lista rola: topo, Novo agendamento e perfil ficam sempre à vista. No celular fica escondida: quem navega é a barra do rodapé.
 */
export function SideNav({
  role = "owner",
  activePros = 1,
  studioName,
  userName = null,
  userEmail = null,
  pendencias,
  attention = false,
  isAdmin = false,
  whatsapp = "unavailable",
  supportUnread = 0,
  version,
}: {
  role?: Role;
  /** Profissionais ativas: com 2 ou mais aparecem Gestão e o selo Admin. */
  activePros?: number;
  studioName: string | null;
  /** Nome de quem está logado, embaixo de "bubbly". Vazio = linha some. */
  userName?: string | null;
  pendencias: number;
  /** Uma conexão pede ação (WhatsApp caiu): ponto âmbar em Ajustes. */
  attention?: boolean;
  isAdmin?: boolean;
  userEmail?: string | null;
  whatsapp?: WhatsAppState;
  /** Respostas do suporte não lidas (número no item do menu do avatar). */
  supportUnread?: number;
  version?: string;
}) {
  const pathname = usePathname();
  const listRef = useNavIndicator<HTMLDivElement>(pathname);

  const link = (item: NavEntry) => {
    const on = isNavActive(pathname, item.href);
    const count = item.href === "/pendencias" && pendencias > 0 ? pendencias : null;
    return (
      <li key={item.href}>
        <Link href={item.href} title={item.label} aria-current={on ? "page" : undefined} className="sidenav-link">
          <NavIcon name={item.icon} />
          <span className="sr-only xl:not-sr-only xl:flex-1">{item.label}</span>
          {item.admin ? (
            // Só com nomes (xl): no trilho o selo não cabe; o leitor de tela ouve "Recursos, só Admin" em qualquer largura
            <span className="sr-only xl:not-sr-only xl:rounded-full xl:bg-wait-bg xl:px-1.5 xl:text-[11px] xl:font-bold xl:leading-5 xl:text-wait">
              <span aria-hidden="true">Admin</span>
              <span className="sr-only">, só Admin</span>
            </span>
          ) : null}
          {item.href === "/ajustes" && attention ? (
            <span className="absolute right-2 top-2 size-2.5 rounded-full bg-wait ring-2 ring-surface">
              <span className="sr-only">, uma conexão pede atenção</span>
            </span>
          ) : null}
          {count ? (
            <>
              {" "}
              <span key={count} className="sidenav-count">
                {count}
              </span>
            </>
          ) : null}
        </Link>
      </li>
    );
  };

  const adminLink = (
    <li>
      <Link href={ADMIN_NAV_ITEM.href} prefetch={false} title="Painel do dono" className="sidenav-link">
        <NavIcon name={ADMIN_NAV_ITEM.icon} />
        <span className="sr-only xl:not-sr-only xl:flex-1">{ADMIN_NAV_ITEM.label}</span>
      </Link>
    </li>
  );

  return (
    <nav aria-label="Navegação principal" data-tour="sidenav" className="sidenav">
      <SideNavBrand href="/agenda" label="Bubbly, início" subtitle={userName} />
      <button type="button" className="sidenav-new" title="Novo agendamento (N)" onClick={() => openNewAppointment()}>
        <NavIcon name="novo" />
        <span className="sr-only xl:not-sr-only xl:flex-1 xl:whitespace-nowrap xl:text-left">Novo agendamento</span>
        <kbd aria-hidden="true" className="sidenav-kbd">
          N
        </kbd>
      </button>
      <div ref={listRef} className="sidenav-scroll">
        <span aria-hidden="true" className="sidenav-indicator" />
        {navFor(role, activePros).map((g) => (
          // Sem role="group"/aria-label: "Início" viraria um 2º rótulo na página e brigaria com o campo Início
          // dos formulários (getByLabel). O título fica como texto lido antes da lista.
          <div key={g.group} className="sidenav-group">
            <p className="sidenav-label">{g.label}</p>
            <ul className="sidenav-list">
              {g.items.map(link)}
              {g.group === "conta" && isAdmin ? adminLink : null}
            </ul>
          </div>
        ))}
      </div>
      <SideNavProfile
        userName={userName}
        userEmail={userEmail}
        studioName={studioName}
        whatsapp={whatsapp}
        supportUnread={supportUnread}
        version={version}
      />
    </nav>
  );
}
