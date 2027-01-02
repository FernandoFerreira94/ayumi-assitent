// src/components/nav/SideNav.tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { useSurfaceGlass } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";
import { TabMark, TabsLens } from "@/components/ui/TabsLens";
import { Vidro } from "@/components/ui/Vidro";
import { seguirVidro } from "@/components/ui/seguirVidro";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import type { Role } from "@/features/team/permissions";
import { openSell } from "@/features/sales/ui/open";
import { openSearch } from "@/features/search/open";
import { useMediaQuery } from "@/lib/use-media";
import { NovoVidro, PainelVidro } from "./MenuVidro";
import { NAV_ICONS } from "./nav-icons";
import type { WhatsAppState } from "@/features/shell/status";
import { ADMIN_NAV_ITEM, isNavActive, navFor, type NavEntry, type NavIconKey } from "./nav-items";
import { SideNavBrand } from "./SideNavBrand";
import { SideNavConnections } from "./SideNavConnections";
import { SideNavHoverCard } from "./SideNavHoverCard";
import { SideNavProfile } from "./SideNavProfile";
import { useNavIndicator } from "./useNavIndicator";
import { useNavText } from "./useNavText";

/** Cookie do estado do menu lateral (recolhido ou aberto). */
export const SIDENAV_COOKIE = "bubbly-sidenav";

/** Faixa do alto e do pé da lista em que o item some no degradê. */
const BORDA_PX = 16;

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
 * Com a chave do vidro (`.sidenav-vidro`) é uma placa só de Liquid Glass, a gota corre até a tela atual e todo botão tem
 * 46 px e canto de pílula, com os nomes à vista ou não.
 */
export function SideNav({
  role = "owner",
  activePros = 1,
  ownsOffers = false,
  conversa = false,
  studioName,
  userName = null,
  userEmail = null,
  pendencias,
  attention = false,
  isAdmin = false,
  whatsapp = "unavailable",
  calendar = false,
  locationOn = false,
  collapsed: initialCollapsed = false,
  supportUnread = 0,
  version,
}: {
  role?: Role;
  /** Profissionais ativas: com 2 ou mais aparecem Gestão e o selo Admin. */
  activePros?: number;
  /** Profissional com a chave de criar ofertas: mostra Planos. */
  ownsOffers?: boolean;
  /** A conta tem a conversa com a Bubbly. */
  conversa?: boolean;
  studioName: string | null;
  /** Nome de quem está logado, embaixo de "bubbly". Vazio = linha some. */
  userName?: string | null;
  pendencias: number;
  /** Uma conexão pede ação (WhatsApp caiu): ponto âmbar em Ajustes. */
  attention?: boolean;
  isAdmin?: boolean;
  userEmail?: string | null;
  whatsapp?: WhatsAppState;
  /** Calendário ligado (Google ou iPhone) e localização do aparelho ligada: os 2 ✓/✕ do botão Conexões. */
  calendar?: boolean;
  locationOn?: boolean;
  /** Menu recolhido (só ícones) a partir de 1280 px; lembrado num cookie, lido no servidor. */
  collapsed?: boolean;
  /** Respostas do suporte não lidas (número no item do menu do avatar). */
  supportUnread?: number;
  version?: string;
}) {
  const nav = useNavText();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const glass = useSurfaceGlass();
  // Só com nomes a partir de 1280 px; o vidro muda com isso (a gota do Novo agendamento some no trilho)
  const larga = useMediaQuery("(min-width: 80rem)");
  const fino = collapsed || !larga;
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    // O CSS desliza a largura: o vidro acompanha até parar
    if (glass)
      navRef.current?.parentElement
        ?.querySelectorAll(".sidenav-vidro, .sidenav-vidro > [data-glass-host]")
        .forEach(seguirVidro);
    // Cookie (não localStorage): o servidor lê e já desenha o menu do jeito certo, sem pular na carga
    document.cookie = `${SIDENAV_COOKIE}=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
  };
  const navRef = useRef<HTMLElement>(null);
  const listRef = useNavIndicator<HTMLDivElement>(pathname);
  // A tela atual fica inteira à vista na lista (só ela rola: scrollIntoView moveria a página)
  useLayoutEffect(() => {
    const box = listRef.current;
    const on = glass ? box?.querySelector('[aria-current="page"]') : null;
    if (!box || !on) return;
    const [b, o] = [box.getBoundingClientRect(), on.getBoundingClientRect()];
    if (o.bottom > b.bottom - BORDA_PX) box.scrollTop += o.bottom - b.bottom + BORDA_PX;
    else if (o.top < b.top + BORDA_PX) box.scrollTop += o.top - b.top - BORDA_PX;
  }, [glass, listRef, pathname]);

  const link = (item: NavEntry) => {
    const on = isNavActive(pathname, item.href);
    const count = item.href === "/pendencias" && pendencias > 0 ? pendencias : null;
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          data-tip-title={nav.label(item.href)}
          data-tip-hint={nav.hint(item.href)}
          aria-current={on ? "page" : undefined}
          className="sidenav-link"
        >
          {glass ? <TabMark on={on} /> : null}
          <NavIcon name={item.icon} />
          <span data-sn-text className="sr-only xl:not-sr-only xl:flex-1">
            {nav.label(item.href)}
          </span>
          {item.admin ? (
            // Só com nomes (xl): no trilho o selo não cabe; o leitor de tela ouve "Financeiro, só Admin" em qualquer largura
            <span className="sr-only xl:not-sr-only xl:rounded-full xl:bg-wait-bg xl:px-1.5 xl:text-[11px] xl:font-bold xl:leading-5 xl:text-wait">
              <span aria-hidden="true">Admin</span>{/* i18n-ok: igual nos três idiomas */}
              <span className="sr-only">{nav.t("selo.soAdmin")}</span>
            </span>
          ) : null}
          {item.href === "/ajustes" && attention ? (
            <span className="absolute right-2 top-2 size-2.5 rounded-full bg-wait ring-2 ring-surface">
              <span className="sr-only">{nav.t("selo.atencao")}</span>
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
      <Link
        href={ADMIN_NAV_ITEM.href}
        prefetch={false}
        data-tip-title={nav.t("lateral.painelDono")}
        data-tip-hint={nav.hint(ADMIN_NAV_ITEM.href)}
        className="sidenav-link"
      >
        <NavIcon name={ADMIN_NAV_ITEM.icon} />
        <span data-sn-text className="sr-only xl:not-sr-only xl:flex-1">
          {nav.label(ADMIN_NAV_ITEM.href)}
        </span>
      </Link>
    </li>
  );

  const secoes = navFor(role, activePros, ownsOffers, conversa);
  const grupos = secoes.map((g) => (
    // Sem role="group"/aria-label: "Início" viraria um 2º rótulo na página e brigaria com o campo Início
    // dos formulários (getByLabel). O título fica como texto lido antes da lista.
    <div key={g.group} className="sidenav-group">
      <p className="sidenav-label">{nav.group(g.group, role)}</p>
      <ul className="sidenav-list">
        {g.items.map(link)}
        {g.group === "conta" && isAdmin ? adminLink : null}
      </ul>
    </div>
  ));

  return (
    <nav
      ref={navRef}
      aria-label={nav.t("lateral.principal")}
      data-tour="sidenav"
      data-collapsed={collapsed ? "true" : undefined}
      data-fino={glass && fino ? "" : undefined}
      data-glass-host={glass ? "" : undefined}
      className={glass ? "sidenav sidenav-vidro" : "sidenav"}
    >
      {glass ? <PainelVidro /> : null}
      <SideNavBrand href="/agenda" label={nav.t("lateral.inicio")} subtitle={userName} />
      <button
        type="button"
        className="sidenav-link sidenav-search"
        title={nav.t("lateral.buscarTitulo")}
        data-tip-title={nav.t("lateral.buscar")}
        data-tip-hint={nav.t("lateral.buscarDica")}
        data-glass-host={glass ? "" : undefined}
        onClick={() => openSearch()}
      >
        {glass ? <Vidro /> : null}
        <Icon name="search" size={22} className="sidenav-icon" />
        <span data-sn-text className="sr-only xl:not-sr-only xl:flex-1 xl:whitespace-nowrap xl:text-left">
          {nav.t("lateral.buscar")}
        </span>
        <kbd aria-hidden="true" className="sidenav-kbd">Ctrl K</kbd> {/* i18n-ok: tecla */}
      </button>
      <button
        type="button"
        className="sidenav-new"
        title={nav.t("lateral.novoTitulo")}
        data-glass-host={glass ? "" : undefined}
        data-glass-tempo={glass ? "quick" : undefined}
        onClick={() => openNewAppointment()}
      >
        {glass ? <NovoVidro gota={!fino} /> : null}
        {glass ? (
          <span className="sidenav-gota" data-glass-drop={fino ? undefined : ""}>
            <NavIcon name="novo" />
          </span>
        ) : (
          <NavIcon name="novo" />
        )}
        <span data-sn-text className="sr-only xl:not-sr-only xl:flex-1 xl:whitespace-nowrap xl:text-left">
          {nav.t("barra.novo")}
        </span>
        <kbd aria-hidden="true" className="sidenav-kbd">
          N
        </kbd>
      </button>
      <button type="button" className="sidenav-link sidenav-search" title={nav.t("lateral.vender")} onClick={() => openSell({ pickNow: true })}>
        <Icon name="coins" size={22} className="sidenav-icon" />
        <span data-sn-text className="sr-only xl:not-sr-only xl:flex-1 xl:whitespace-nowrap xl:text-left">
          {nav.t("lateral.vender")}
        </span>
      </button>
      <div ref={listRef} className="sidenav-scroll">
        {glass ? (
          // A gota mede e corre sobre a lista inteira, não só sobre a parte à vista
          <div data-glass-host="" className="sidenav-itens">
            <TabsLens value={secoes.flatMap((g) => g.items).find((i) => isNavActive(pathname, i.href))?.href ?? ""} />
            {grupos}
          </div>
        ) : (
          <>
            <span aria-hidden="true" className="sidenav-indicator" />
            {grupos}
          </>
        )}
      </div>
      <div className="sidenav-foot">
        <SideNavConnections whatsapp={whatsapp} calendar={calendar} locationOn={locationOn} />
        <button
          type="button"
          title={nav.t(collapsed ? "lateral.expandir" : "lateral.recolher")}
          aria-label={nav.t(collapsed ? "lateral.expandir" : "lateral.recolher")}
          aria-expanded={!collapsed}
          onClick={toggle}
          className="sidenav-link sidenav-toggle"
        >
          <Icon name="panelLeft" size={22} className="sidenav-icon" />
        </button>
      </div>
      <SideNavProfile
        collapsed={collapsed}
        userName={userName}
        userEmail={userEmail}
        studioName={studioName}
        whatsapp={whatsapp}
        supportUnread={supportUnread}
        version={version}
      />
      <SideNavHoverCard navRef={navRef} />
    </nav>
  );
}
