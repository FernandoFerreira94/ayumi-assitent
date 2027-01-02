"use client";

import { type RefObject, useState } from "react";
import { VidroDialogo } from "@/components/ui/Pergunta";
import { useGlass } from "@/features/glass/useGlass";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { signOutAndReload } from "./SignOutButton";
import { useTranslations } from "next-intl";

/**
 * "Sair da conta?" no meio da tela (tablet e desktop), com o foco no Cancelar. Quem abre chama
 * `dialogRef.current.showModal()`: o menu do avatar (SideNavProfile) e o pé do menu do /admin (SideNavSignOut).
 */
export function SignOutDialog({ dialogRef }: { dialogRef: RefObject<HTMLDialogElement | null> }) {
  const [busy, setBusy] = useState(false);
  const t = useTranslations("menu");
  const glass = useGlass();
  useCloseOnHide(dialogRef);
  const close = () => dialogRef.current?.close();

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="signout-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) close();
      }}
      className={`notif-dialog ${glass ? "opiniao-vidro" : ""}`}
      data-glass-skip=""
    >
      <div
        data-glass-host={glass ? "" : undefined}
        className={`notif-panel grid w-[min(92vw,380px)] gap-4 p-6 ${glass ? "relative rounded-[34px]" : "rounded-[28px]"}`}
      >
        {glass ? <VidroDialogo /> : null}
        <div className="grid gap-1">
          <h2 id="signout-title" className="text-xl font-bold">
            {t("sair.pergunta")}
          </h2>
          <p className="text-[15px] font-semibold text-muted">
            {t("sair.aviso")}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            // Foco no Cancelar: Enter sem querer não sai da conta
            autoFocus
            onClick={close}
            className="min-h-11 flex-1 rounded-full border border-line bg-surface font-bold"
          >
            {t("sair.cancelar")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              if (!(await signOutAndReload())) setBusy(false);
            }}
            className="min-h-11 flex-1 rounded-full bg-fail font-bold text-white disabled:opacity-60"
          >
            {t(busy ? "sair.saindo" : "sair.acao")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
