"use client";

import { Iniciais } from "@/components/ui/Iniciais";
import Link from "next/link";
import { useRef } from "react";
import { Icon, type IconName } from "@/components/ui/Icon";
import type { WhatsAppState } from "@/features/shell/status";
import { PRIVACY_URL } from "@/lib/legal";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { initials } from "./AppMenu";
import { ShortcutsDialog, openShortcutsHelp } from "./ShortcutsDialog";
import { SignOutDialog } from "./SignOutDialog";
import { useTranslations } from "next-intl";

/** Daqui para cima o menu lateral mostra nomes e o cartão abre acima do avatar; abaixo (trilho), ao lado. */
const WIDE_PX = 1280;
const GAP_PX = 8;

/**
 * Avatar no pé do menu lateral (tablet e desktop). O clique abre um cartão branco sólido com o perfil, suporte, atalhos,
 * privacidade e "Sair da conta" (com confirmação). <dialog> modal: foco preso, Esc e clique fora fecham, e o top layer
 * escapa do `overflow` do menu. O fundo é transparente: a tela não escurece. No celular o equivalente é o AppMenu.
 */
export function SideNavProfile({
  userName,
  userEmail = null,
  studioName,
  whatsapp = "unavailable",
  supportUnread = 0,
  version,
  collapsed = false,
}: {
  userName: string | null;
  userEmail?: string | null;
  studioName: string | null;
  whatsapp?: WhatsAppState;
  supportUnread?: number;
  version?: string;
  /** Menu lateral recolhido: o cartão abre ao lado, como no trilho. */
  collapsed?: boolean;
}) {
  const t = useTranslations("menu");
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDialogElement>(null);
  const signOutRef = useRef<HTMLDialogElement>(null);
  useCloseOnHide(menuRef);
  const name = userName?.trim() || null;
  const abbr = initials(name ?? studioName);
  const title = studioName ?? name ?? t("perfil.meuEstabelecimento");

  const open = () => {
    const btn = btnRef.current;
    const menu = menuRef.current;
    if (!btn || !menu) return;
    const r = btn.getBoundingClientRect();
    const wide = window.innerWidth >= WIDE_PX && !collapsed;
    // Largo: acima do avatar, alinhado à esquerda dele. Trilho: ao lado, com o pé alinhado ao do avatar.
    menu.style.left = `${wide ? r.left : r.right + GAP_PX * 1.5}px`;
    menu.style.bottom = `${window.innerHeight - (wide ? r.top - GAP_PX : r.bottom)}px`;
    menu.dataset.side = wide ? "top" : "right";
    menu.showModal();
  };
  const close = () => menuRef.current?.close();
  const askSignOut = () => {
    close();
    signOutRef.current?.showModal();
  };

  // Setas ↑/↓ andam entre os itens, como num menu do sistema
  const onKeyDown = (e: React.KeyboardEvent<HTMLDialogElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-menu-item]")];
    if (items.length === 0) return;
    e.preventDefault();
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        title={t("perfil.titulo")}
        aria-haspopup="dialog"
        onClick={open}
        className="sidenav-link sidenav-profile"
      >
        <span aria-hidden="true" className="sidenav-avatar">
          <Iniciais>{abbr}</Iniciais>
        </span>
        <span data-sn-text className="sr-only xl:not-sr-only xl:grid xl:min-w-0 xl:flex-1 xl:text-left xl:leading-tight">
          <span className="truncate font-bold">{title}</span>{" "}
          <span className="truncate text-xs text-muted">{t("perfil.titulo")}</span>
        </span>
        <Icon name="chevronUp" size={16} className="hidden text-muted xl:block" />
      </button>

      <dialog
        ref={menuRef}
        aria-label={t("perfil.titulo")}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        onKeyDown={onKeyDown}
        className="profile-menu"
      >
        <div className="grid gap-0.5 p-2.5">
          <div className="flex items-center gap-3 px-2.5 pb-2 pt-2.5">
            <span aria-hidden="true" className="sidenav-avatar profile-menu-avatar">
              <Iniciais>{abbr}</Iniciais>
            </span>
            <div className="min-w-0">
              <b className="block truncate text-[17px] leading-tight">{name ?? t("menu.voce")}</b>
              {studioName ? (
                <span className="block truncate text-[13px] font-semibold text-muted">{studioName}</span>
              ) : null}
              {userEmail ? (
                <span className="hidden truncate text-[13px] font-semibold text-muted xl:block">{userEmail}</span>
              ) : null}
            </div>
          </div>
          {whatsapp === "open" ? (
            <span className="mx-2.5 mb-1.5 inline-flex items-center gap-1.5 justify-self-start rounded-full bg-ok-bg px-2.5 py-1 text-xs font-bold text-ok">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-ok" />
              {t("perfil.whatsappOk")}
            </span>
          ) : whatsapp === "other" ? (
            <Link
              href="/ajustes/whatsapp"
              onClick={close}
              data-menu-item
              className="mx-2.5 mb-1.5 inline-flex items-center gap-1.5 justify-self-start rounded-full bg-fail-bg px-2.5 py-1 text-xs font-bold text-fail"
            >
              <span aria-hidden="true" className="size-1.5 rounded-full bg-fail" />
              {t("perfil.whatsappCaiu")}
            </Link>
          ) : null}

          <MenuItem
            href="/perfil"
            icon="user"
            label={t("menu.meuPerfil")}
            hint={t("perfil.nomeSenha")}
            onClick={close}
          />
          <MenuItem
            href="/ajustes/suporte"
            icon="help"
            label={t("itens.ajustes_suporte")}
            hint={t("perfil.faleConosco")}
            onClick={close}
            badge={supportUnread}
          />
          <MenuItem
            icon="keyboard"
            label={t("perfil.atalhos")}
            kbd="?"
            onClick={() => {
              close();
              openShortcutsHelp();
            }}
          />
          <MenuItem
            href={PRIVACY_URL}
            external
            icon="shield"
            label={t("perfil.privacidade")}
            hint={t("perfil.privacidadeDica")}
            onClick={close}
          />

          <hr className="mx-2 my-1.5 border-line" />
          <button type="button" data-menu-item data-ajuda="sair" onClick={askSignOut} className="profile-menu-item text-fail">
            <span aria-hidden="true" className="profile-menu-icon bg-fail-bg text-fail">
              <Icon name="logout" size={18} />
            </span>
            <span className="flex-1 text-left font-bold">{t("sair.conta")}</span>
            {version ? <span className="font-mono text-xs font-medium text-muted">Bubbly {version}</span> : null}
          </button>
        </div>
      </dialog>

      <SignOutDialog dialogRef={signOutRef} />
      <ShortcutsDialog />
    </>
  );
}

function MenuItem({
  href,
  external = false,
  icon,
  label,
  hint,
  kbd,
  badge = 0,
  onClick,
}: {
  href?: string;
  external?: boolean;
  icon: IconName;
  label: string;
  hint?: string;
  kbd?: string;
  badge?: number;
  onClick: () => void;
}) {
  const t = useTranslations("menu");
  const body = (
    <>
      <span aria-hidden="true" className="profile-menu-icon">
        <Icon name={icon} size={18} />
      </span>
      <span className="grid min-w-0 flex-1 text-left">
        <span>{label}</span>
        {hint ? <span className="hidden truncate text-xs font-semibold text-muted xl:block">{hint}</span> : null}
      </span>
      {kbd ? (
        <kbd aria-hidden="true" className="kbd-key">
          {kbd}
        </kbd>
      ) : null}
      {badge > 0 ? (
        <span className="rounded-full bg-primary px-2 text-xs font-bold leading-5 text-on-primary">
          <span className="sr-only">, </span>
          {badge > 9 ? "9+" : badge}
          <span className="sr-only"> {t(badge === 1 ? "perfil.respostaNova" : "perfil.respostasNovas")}</span>
        </span>
      ) : null}
    </>
  );
  if (!href) {
    return (
      <button type="button" data-menu-item onClick={onClick} className="profile-menu-item">
        {body}
      </button>
    );
  }
  if (external) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        data-menu-item
        onClick={onClick}
        className="profile-menu-item"
      >
        {body}
      </a>
    );
  }
  return (
    <Link href={href} data-menu-item onClick={onClick} className="profile-menu-item">
      {body}
    </Link>
  );
}
