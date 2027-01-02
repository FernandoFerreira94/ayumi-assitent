"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { initials } from "@/components/nav/AppMenu";
import { ConnectionTiles } from "@/components/nav/ConnectionTiles";
import { useConnections } from "@/components/nav/connections";
import type { MenuData } from "@/components/nav/menu-data";
import { NAV_ICONS } from "@/components/nav/nav-icons";
import { ADMIN_NAV_ITEM, HELP_NAV_ITEM, isNavActive, navFor, type NavEntry } from "@/components/nav/nav-items";
import { SignOutButton } from "@/components/nav/SignOutButton";
import { svg } from "@/components/nav/tabs";
import { useNavText } from "@/components/nav/useNavText";
import { Icon } from "@/components/ui/Icon";
import { Iniciais } from "@/components/ui/Iniciais";
import { InstallSheet } from "@/features/install/InstallGuide";
import { useInstall } from "@/features/install/useInstall";
import { openSearch } from "@/features/search/open";
import { useCasca } from "./casca";
import { decide, fecharMenu, useMenu } from "./menu";
import { useDuet } from "./useDuet";

/** Quanto a página anda para a direita (a mesma medida do CSS). */
const LARGURA = 286;
/** Se a tela nova demorar mais que isto, a página volta mesmo assim. */
const ESPERA_MS = 400;

type Item = Pick<NavEntry, "href" | "icon" | "admin">;

/** Menu do Duet: fica atrás da página, que escorrega para a direita. Os itens são os mesmos do menu de sempre (`navFor`). */
export function Menu({ inicial, version }: { inicial: MenuData; version: string }) {
  const { aberto } = useMenu();
  const nav = useNavText();
  const duet = useDuet();
  const dados = useCasca().menu ?? inicial;
  const pathname = usePathname();
  const on = duet && aberto;
  const painel = useRef<HTMLDivElement>(null);
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  const arrasto = useRef<{ x: number; t: number; dx: number } | null>(null);
  const { items: conexoes } = useConnections({ whatsapp: dados.whatsapp, calendar: dados.calendar, locationOn: dados.locationOn });
  const install = useInstall();
  const [instalar, setInstalar] = useState(false);

  useEffect(() => {
    if (!on) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    painel.current?.focus({ preventScroll: true });
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open], [data-vaul-drawer]")) return;
      fecharMenu();
      requestAnimationFrame(() => document.querySelector<HTMLElement>(".duet-esq")?.focus({ preventScroll: true }));
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [on]);

  // A tela escolhida já trocou por trás: agora a página volta. O respiro deixa a troca terminar antes do movimento
  useEffect(() => {
    clearTimeout(espera.current);
    const id = setTimeout(fecharMenu, 60);
    return () => clearTimeout(id);
  }, [pathname]);

  const foi = (href: string) => {
    if (href === pathname) return fecharMenu();
    espera.current = setTimeout(fecharMenu, ESPERA_MS);
  };
  const solta = () => {
    const a = arrasto.current;
    arrasto.current = null;
    document.documentElement.style.removeProperty("--palco-dx");
    delete document.documentElement.dataset.palcoDedo;
    if (!a) return;
    if (Math.abs(a.dx) < 6 || !decide(a.dx, performance.now() - a.t, true)) fecharMenu();
  };

  const linha = (i: Item) => {
    const ativo = isNavActive(pathname, i.href) && !(i.href === "/ajustes" && pathname.startsWith(HELP_NAV_ITEM.href));
    const n = i.href === "/pendencias" ? dados.pendencias : i.href === HELP_NAV_ITEM.href ? dados.supportUnread : 0;
    return (
      <li key={i.href}>
        <Link
          href={i.href}
          // /admin registra cada visita: não pré-carregar
          prefetch={i.href === ADMIN_NAV_ITEM.href ? false : undefined}
          aria-current={ativo ? "page" : undefined}
          className="duet-item"
          onClick={() => foi(i.href)}
        >
          {svg(NAV_ICONS[i.icon])}
          <span className="min-w-0 truncate">{nav.label(i.href)}</span>
          {i.admin ? (
            <small>
              <span aria-hidden="true">Admin</span>
              <span className="sr-only">{nav.t("selo.soAdmin")}</span>
            </small>
          ) : null}
          {i.href === "/ajustes" && dados.whatsapp === "other" ? (
            <i className="duet-alerta">
              <span className="sr-only">{nav.t("selo.atencao")}</span>
            </i>
          ) : null}
          {n ? (
            <em>
              <span className="sr-only">, </span>
              {n > 9 ? "9+" : n}
            </em>
          ) : null}
        </Link>
      </li>
    );
  };

  return (
    <div
      className="duet-menu"
      role="dialog"
      aria-modal="true"
      aria-label={nav.t("menu.nome")}
      data-mover="menu"
      inert={!on}
      // A página aberta atrás fica inerte: o toque nela chega aqui, e fecha
      onPointerDown={(e) => {
        if (painel.current?.contains(e.target as Node)) return;
        arrasto.current = { x: e.clientX, t: performance.now(), dx: 0 };
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        const a = arrasto.current;
        if (!a) return;
        a.dx = Math.min(0, Math.max(-LARGURA, e.clientX - a.x));
        document.documentElement.dataset.palcoDedo = "";
        document.documentElement.style.setProperty("--palco-dx", `${1 + a.dx / LARGURA}`);
      }}
      onPointerUp={solta}
      onPointerCancel={solta}
    >
      <div ref={painel} tabIndex={-1} className="duet-lado">
        <Link href="/perfil" aria-label={nav.t("menu.meuPerfil")} className="duet-quem" onClick={() => foi("/perfil")}>
          <span aria-hidden="true" className="duet-foto">
            <Iniciais>{initials(dados.userName)}</Iniciais>
          </span>
          <span className="min-w-0">
            <b className="block truncate">{dados.userName ?? nav.t("menu.voce")}</b>
            {dados.studioName ? <span className="block truncate text-sm font-semibold text-muted">{dados.studioName}</span> : null}
          </span>
        </Link>
        <button
          type="button"
          className="duet-item"
          aria-label={nav.t("lateral.buscar")}
          onClick={() => {
            fecharMenu();
            openSearch();
          }}
        >
          <Icon name="search" size={22} />
          Buscar
        </button>
        {navFor(dados.role, dados.activePros, dados.ownsOffers, true).map((g) => (
          <div key={g.group}>
            <p className="duet-grupo">{nav.group(g.group, dados.role)}</p>
            <ul>
              {(g.group === "conta" ? [...g.items, HELP_NAV_ITEM, ...(dados.isAdmin ? [ADMIN_NAV_ITEM] : [])] : g.items).map(linha)}
            </ul>
          </div>
        ))}
        <p className="duet-grupo">{nav.t("conexoes.titulo")}</p>
        <div className="duet-conexoes">
          <ConnectionTiles items={conexoes} onNavigate={() => foi("")} />
        </div>
        {install ? (
          <>
            <button type="button" className="duet-item" aria-label="Instalar o app" onClick={() => setInstalar(true)}>
              <Icon name="download" size={22} />
              Instalar o app
            </button>
            <InstallSheet install={install} open={instalar} onOpenChange={setInstalar} />
          </>
        ) : null}
        <SignOutButton />
        <span className="px-2.5 font-mono text-xs text-muted">Bubbly {version}</span>
        <button type="button" className="sr-only focus:not-sr-only" onClick={fecharMenu}>
          {nav.t("menu.fechar")}
        </button>
      </div>
    </div>
  );
}
