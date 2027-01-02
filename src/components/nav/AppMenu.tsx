"use client";

import { Iniciais } from "@/components/ui/Iniciais";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { BotaoLink } from "@/components/ui/Botao";
import { useSurfaceGlass } from "@/components/ui/GlassFill";
import type { WhatsAppState } from "@/features/shell/status";
import type { Role } from "@/features/team/permissions";
import { NAV_ICONS } from "./nav-icons";
import { ADMIN_NAV_ITEM, HELP_NAV_ITEM, isNavActive, navFor, type NavEntry } from "./nav-items";
import { ConnectionTiles } from "./ConnectionTiles";
import { useConnections } from "./connections";
import { CardVidro } from "./MenuVidro";
import { SignOutButton } from "./SignOutButton";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { useNavText } from "./useNavText";

const icon = (d: React.ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    className="size-5 shrink-0 text-primary-text"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {d}
  </svg>
);

/** Atalho do painel do dono da plataforma (não é o selo "Admin" das telas da dona): fim do grupo Conta. */
const ADMIN_ITEM: Pick<NavEntry, "href" | "label" | "icon" | "admin"> = ADMIN_NAV_ITEM;
const HELP_ITEM: typeof ADMIN_ITEM = HELP_NAV_ITEM;

/** Arrastar a folha para cima mais que isso fecha; menos, ela volta. */
const DRAG_CLOSE_PX = 60;
/** Fim da subida da folha (.app-menu, 0,45 s): só então o vidro dos cards é desmontado. */
const LEAVE_MS = 500;

export function initials(name: string | null | undefined): string {
  const parts = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (parts.length === 0) return "?";
  const first = parts[0]!.charAt(0);
  const last = parts.length > 1 ? parts[parts.length - 1]!.charAt(0) : "";
  return (first + last).toUpperCase();
}

/**
 * Avatar do header que abre o menu numa folha de vidro que desce do topo, sem trocar de página.
 * <dialog> modal dá foco preso, Esc e fundo inerte de graça.
 */
export function AppMenu({
  role = "owner",
  activePros = 1,
  ownsOffers = false,
  userName,
  studioName,
  whatsapp,
  calendar = false,
  locationOn = false,
  pendencias,
  version,
  isAdmin = false,
}: {
  /** Papel de quem está logado: some o item das telas que ele não abre. */
  role?: Role;
  /** Profissionais ativas: com 2 ou mais aparecem Gestão e o selo Admin. */
  activePros?: number;
  /** Profissional com a chave de criar ofertas: mostra Planos. */
  ownsOffers?: boolean;
  userName: string | null;
  studioName: string | null;
  whatsapp: WhatsAppState;
  /** Calendário ligado (Google ou iPhone) e localização do aparelho ligada, para os ✓/✕ das conexões. */
  calendar?: boolean;
  locationOn?: boolean;
  pendencias: number;
  version: string;
  isAdmin?: boolean;
}) {
  const nav = useNavText();
  const ref = useRef<HTMLDialogElement>(null);
  useCloseOnHide(ref);
  const dragFrom = useRef<number | null>(null);
  const pathname = usePathname();
  const abbr = initials(userName);
  const { items: connections } = useConnections({ whatsapp, calendar, locationOn });
  // Conexão que pede ação (hoje: WhatsApp caiu): ponto âmbar no avatar e em Ajustes, para ver sem abrir nada
  const attention = whatsapp === "other";

  // Vidro nos cards só com o menu na tela: são mais de 15 peças
  const glass = useSurfaceGlass();
  const [shown, setShown] = useState(false);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaving.current), []);

  const open = () => {
    clearTimeout(leaving.current);
    setShown(true);
    ref.current?.showModal();
  };
  const close = () => ref.current?.close();
  const follow = (dy: number) => {
    // Só acompanha o dedo para cima; para baixo a folha já está no lugar
    if (ref.current) ref.current.style.translate = dy < 0 ? `0 ${dy}px` : "";
  };
  const endDrag = (y: number) => {
    if (dragFrom.current === null) return;
    const dy = y - dragFrom.current;
    dragFrom.current = null;
    follow(0);
    if (dy < -DRAG_CLOSE_PX) close();
  };

  return (
    <>
      <button
        type="button"
        aria-label={nav.t(attention ? "menu.abrirAtencao" : "menu.abrir")}
        aria-haspopup="dialog"
        onClick={open}
        className="avatar relative grid size-11 shrink-0 place-content-center rounded-full text-sm font-bold text-white"
      >
        <Iniciais>{abbr}</Iniciais>
        {/* Selo ☰: deixa claro que o avatar abre o menu */}
        <span
          aria-hidden="true"
          data-testid="menu-selo"
          className="absolute -bottom-1 -right-1 grid size-[18px] place-content-center rounded-full bg-white shadow-sm"
        >
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="var(--primary-text)" strokeWidth="2.6" strokeLinecap="round">
            <path d="M4 7h16M4 12h16M4 17h10" />
          </svg>
        </span>
        {attention ? (
          <span
            aria-hidden="true"
            data-testid="menu-alerta"
            className="absolute -right-0.5 -top-0.5 size-3 rounded-full bg-wait ring-2 ring-surface"
          />
        ) : null}
      </button>
      <dialog
        ref={ref}
        aria-label={nav.t("menu.nome")}
        // Toque no fundo: o alvo é o próprio <dialog>, porque o conteúdo fica num div por dentro
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") dragFrom.current = e.clientY;
        }}
        onPointerMove={(e) => {
          if (dragFrom.current !== null) follow(e.clientY - dragFrom.current);
        }}
        onPointerUp={(e) => endDrag(e.clientY)}
        onPointerCancel={() => endDrag(dragFrom.current ?? 0)}
        onClose={() => {
          leaving.current = setTimeout(() => setShown(false), LEAVE_MS);
        }}
        className={glass ? "app-menu app-menu-vidro" : "app-menu"}
      >
        <div className="status-fill" aria-hidden="true" />
        {/* Coluna minmax(0,1fr): sem ela o nome longo (truncate) alarga o grid além da tela e empurra tudo à direita */}
        <div className="mx-auto grid w-full max-w-[520px] grid-cols-[minmax(0,1fr)] gap-3 pb-3 pl-[max(env(safe-area-inset-left),16px)] pr-[max(env(safe-area-inset-right),16px)] pt-[max(env(safe-area-inset-top),16px)]">
          <Link href="/perfil" onClick={close} aria-label={nav.t("menu.meuPerfil")} className="profile-link flex items-center gap-3">
            <span
              aria-hidden="true"
              className="avatar grid size-13 shrink-0 place-content-center rounded-full text-[17px] font-bold text-white"
            >
              <Iniciais vivo={shown}>{abbr}</Iniciais>
            </span>
            <div className="min-w-0 flex-1">
              <b className="block truncate text-[17px] leading-tight">{userName ?? nav.t("menu.voce")}</b>
              {studioName ? (
                <span className="block truncate text-sm font-semibold text-muted">{studioName}</span>
              ) : null}
            </div>
            <Mascot idle size={64} className="shrink-0" />
          </Link>
          <BotaoLink
            href="/perfil"
            onClick={close}
            className="btn-tint flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-bold"
          >
            {nav.t("menu.meuPerfil")}
          </BotaoLink>
          {/* Grupos por intenção (prancha gestão v2, tela 1): título pequeno e cartões de 3 em 3 */}
          <div className="grid gap-1">
            {navFor(role, activePros, ownsOffers).map((g) => (
              // Sem aria-label/heading: "Início" viraria um 2º rótulo na página (mesmo motivo do SideNav)
              <div key={g.group}>
                <p className="px-2 pb-1.5 pt-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                  {nav.group(g.group, role)}
                </p>
                <ul className="grid grid-cols-3 gap-2 [&>li]:min-w-0">
                  {(g.group === "conta" ? [...g.items, HELP_ITEM, ...(isAdmin ? [ADMIN_ITEM] : [])] : g.items).map((item) => {
                    const badge = item.href === "/pendencias" && pendencias > 0 ? pendencias : 0;
                    const alert = item.href === "/ajustes" && attention;
                    // Na Ajuda (filha de Ajustes) só a Ajuda acende
                    const on = isNavActive(pathname, item.href) && !(item.href === "/ajustes" && pathname.startsWith(HELP_NAV_ITEM.href));
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={close}
                          // /admin registra cada visita: não pré-carregar
                          prefetch={item.href === ADMIN_ITEM.href ? false : undefined}
                          aria-current={on ? "page" : undefined}
                          data-glass-host={glass ? "" : undefined}
                          className={
                            glass
                              ? "menu-card"
                              : "relative flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-2xl border border-line bg-surface px-1 py-3 text-center text-[13px] font-semibold shadow-[0_6px_16px_-6px_rgba(40,24,110,0.28)] hover:bg-soft aria-[current=page]:bg-soft"
                          }
                        >
                          {glass && shown ? <CardVidro on={on} /> : null}
                          {icon(NAV_ICONS[item.icon])}
                          {nav.label(item.href)}
                          {item.admin ? (
                            <span className={`absolute rounded-full bg-wait-bg px-1.5 text-[11px] font-bold leading-4 text-wait ${glass ? "-top-1.5 right-2" : "right-1.5 top-1.5"}`}>
                              <span aria-hidden="true">Admin</span>{/* i18n-ok: igual nos três idiomas */}
                              <span className="sr-only">{nav.t("selo.soAdmin")}</span>
                            </span>
                          ) : null}
                          {alert ? (
                            <span className="absolute right-2.5 top-2.5 size-2.5 rounded-full bg-wait">
                              <span className="sr-only">{nav.t("selo.atencao")}</span>
                            </span>
                          ) : null}
                          {badge ? (
                            <span className="absolute right-2 top-1.5 rounded-full bg-fail px-1.5 text-xs font-bold leading-5 text-white">
                              <span className="sr-only">, </span>
                              {badge > 9 ? "9+" : badge}
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
          {/* Sair à esquerda; à direita, em coluna: as 4 conexões de Ajustes (só ✓/✕, cada uma leva à sua seção) e a versão embaixo */}
          <div className="flex items-end justify-between gap-2">
            <SignOutButton />
            <div className="flex flex-col items-end gap-1">
              <div className="conn-strip">
                <ConnectionTiles items={connections} onNavigate={close} />
              </div>
              <span className="px-1 font-mono text-xs text-muted">Bubbly {version}</span>
            </div>
          </div>
          <button type="button" onClick={close} className="sr-only focus:not-sr-only">
            {nav.t("menu.fechar")}
          </button>
          {/* Puxador embaixo: é dali que o polegar arrasta a folha de volta para cima */}
          <span aria-hidden="true" className="h-[5px] w-10 justify-self-center rounded-full bg-line" />
        </div>
      </dialog>
    </>
  );
}
