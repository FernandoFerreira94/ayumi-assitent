"use client";

import { lazy, useEffect, useRef } from "react";
import { useDespedida } from "./despedida";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { useSurfaceGlass } from "./GlassFill";
import { Reserva } from "@/components/ui/Reserva";
import { useTranslations } from "next-intl";

const DialogGlass = lazy(() => import("@/features/launch/DialogGlass"));

/** Vidro do painel de um <dialog>: primeiro filho de um elemento com `data-glass-host`. */
export function VidroDialogo() {
  if (!useSurfaceGlass()) return null;
  return (
    <Reserva fallback={null}>
      <DialogGlass />
    </Reserva>
  );
}

/**
 * Pergunta no meio da tela antes de uma ação que derruba algo (prancha 6), com o foco no Cancelar.
 * Só use em tela que já conferiu `useGlass()`.
 */
export function Pergunta({
  titulo,
  texto,
  acao,
  ocupado,
  ocupadoLabel,
  onConfirm,
  onClose,
}: {
  titulo: string;
  texto: string;
  acao: string;
  ocupado: boolean;
  ocupadoLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("ui");
  const ref = useRef<HTMLDialogElement>(null);
  useCloseOnHide(ref);
  useDespedida(ref);
  const cancelar = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    // Enter ou toque sem querer não confirma
    cancelar.current?.focus();
  }, []);
  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-label={titulo}
      className="notif-dialog opiniao-vidro"
      data-glass-skip=""
      // O menu do celular também é um <dialog>: sem parar aqui, o fechar desta fecharia o de baixo
      onClose={(e) => {
        e.stopPropagation();
        // Reaberto no mesmo instante (o React monta duas vezes em desenvolvimento): não é um fechar de verdade
        if (!e.currentTarget.open) onClose();
      }}
      onCancel={(e) => {
        e.stopPropagation();
        if (ocupado) e.preventDefault();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget && !ocupado) ref.current?.close();
      }}
    >
      <div data-glass-host="" className="notif-panel relative w-[min(92vw,360px)] rounded-[34px]">
        <VidroDialogo />
        <div className="relative z-10 grid gap-4 p-3 pt-6">
          <div className="grid gap-1 px-3">
            <h2 className="text-xl font-bold">{titulo}</h2>
            <p className="text-[15px] font-semibold text-muted">{texto}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              ref={cancelar}
              disabled={ocupado}
              onClick={() => ref.current?.close()}
              className="min-h-12 rounded-full bg-soft px-4 font-bold text-primary-text"
            >
              {t("cancelar")}
            </button>
            <button
              type="button"
              disabled={ocupado}
              aria-busy={ocupado}
              onClick={onConfirm}
              className="min-h-12 rounded-full bg-fail px-4 font-bold text-white disabled:opacity-60"
            >
              {ocupado ? ocupadoLabel : acao}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
