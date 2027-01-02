"use client";

import Link from "next/link";
import { useRef } from "react";
import { Icon } from "@/components/ui/Icon";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { ConnectionTiles } from "./ConnectionTiles";
import { downSentence, useConnections } from "./connections";
import type { WhatsAppState } from "@/features/shell/status";
import { useTranslations } from "next-intl";

const GAP_PX = 12;

/**
 * Botão "Conexões" do menu lateral: o contador vermelho só aparece quando algo está desligado. O clique abre um
 * cartão (<dialog> modal com fundo transparente, ao lado do menu) com os 4 ícones e ✓/✕; cada ícone e o
 * título levam a Ajustes. No trilho o contador vai para o canto do ícone.
 */
export function SideNavConnections({
  whatsapp,
  calendar,
  locationOn,
}: {
  whatsapp: WhatsAppState;
  calendar: boolean;
  locationOn: boolean;
}) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const t = useTranslations("menu");
  const menuRef = useRef<HTMLDialogElement>(null);
  useCloseOnHide(menuRef);
  const { items, down } = useConnections({ whatsapp, calendar, locationOn });
  const sentence = downSentence(items, t);

  const open = () => {
    const btn = btnRef.current;
    const menu = menuRef.current;
    if (!btn || !menu) return;
    const r = btn.getBoundingClientRect();
    const nav = btn.closest("nav")?.getBoundingClientRect();
    menu.style.left = `${(nav?.right ?? r.right) + GAP_PX}px`;
    menu.style.bottom = `${window.innerHeight - r.bottom}px`;
    menu.showModal();
  };
  const close = () => menuRef.current?.close();

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        data-tip-title={t("conexoes.titulo")}
        data-tip-hint={t("conexoes.dica")}
        aria-haspopup="dialog"
        onClick={open}
        className="sidenav-link sidenav-conn"
      >
        <Icon name="link" size={22} className="sidenav-icon" />
        <span data-sn-text className="sr-only xl:not-sr-only xl:flex-1 xl:text-left">
          {t("conexoes.titulo")}
        </span>
        {down > 0 ? (
          <span key={down} className="sidenav-count sidenav-count-alert">
            {down}
            <span className="sr-only"> {t(down === 1 ? "conexoes.uma" : "conexoes.varias")}</span>
          </span>
        ) : null}
      </button>
      <dialog
        ref={menuRef}
        aria-label={t("conexoes.titulo")}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        className="profile-menu conn-menu"
        data-side="right"
      >
        <div className="grid gap-2 p-3">
          <Link href="/ajustes" onClick={close} className="conn-menu-head">
            <b>{t("conexoes.titulo")}</b>
            <span className="inline-flex items-center gap-1 text-sm font-bold text-primary-text">
              {t("conexoes.ajustes")}
              <Icon name="arrowRight" size={14} />
            </span>
          </Link>
          <ConnectionTiles items={items} onNavigate={close} />
          {sentence ? <p className="conn-menu-note">{sentence}</p> : null}
        </div>
      </dialog>
    </>
  );
}
