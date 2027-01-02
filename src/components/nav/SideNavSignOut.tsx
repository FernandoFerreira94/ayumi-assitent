"use client";

import { useRef } from "react";
import { Icon } from "@/components/ui/Icon";
import { SignOutDialog } from "./SignOutDialog";
import { useTranslations } from "next-intl";

/**
 * "Sair da conta" no pé do menu lateral do /admin. No app, quem sai é o menu do avatar (SideNavProfile no
 * tablet/desktop, AppMenu no celular). Pede confirmação num diálogo no meio da tela.
 */
export function SideNavSignOut() {
  const ref = useRef<HTMLDialogElement>(null);
  const t = useTranslations("menu");
  return (
    <>
      <button
        type="button"
        title={t("sair.conta")}
        onClick={() => ref.current?.showModal()}
        className="sidenav-link sidenav-signout"
      >
        <Icon name="logout" size={22} className="sidenav-icon" />
        <span className="sr-only xl:not-sr-only xl:flex-1 xl:text-left">{t("sair.conta")}</span>
      </button>
      <SignOutDialog dialogRef={ref} />
    </>
  );
}
