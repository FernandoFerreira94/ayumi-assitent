"use client";

import { lazy } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { SubmitButton } from "./SubmitButton";
import type { Salvar } from "./useSalvo";
import { Reserva } from "@/components/ui/Reserva";

const SaveGlass = lazy(() => import("./SaveGlass").then((m) => ({ default: m.SaveGlass })));

export type SaveButtonProps = {
  children: string;
  pendingLabel: string;
  /** Texto do botão de vidro parado ("Salvar cliente"); sem ele, o mesmo de sempre. */
  glassLabel?: string;
  /** O que o botão de vidro mostra quando deu certo: "Cliente salvo". */
  savedLabel: string;
  /** De `useSalvo()`, no formulário que salva. */
  salvar: Salvar;
  pending?: boolean;
  disabled?: boolean;
  className?: string;
};

/** Salvar de um cadastro. Com a chave do vidro, o botão mostra o andamento, o "salvo" e a falha nele mesmo (prancha 1). */
export function SaveButton({ glassLabel, savedLabel, salvar, ...plain }: SaveButtonProps) {
  const today = <SubmitButton {...plain} />;
  if (!useGlass()) return today;
  return (
    <Reserva fallback={today}>
      <SaveGlass
        label={glassLabel ?? plain.children}
        pendingLabel={plain.pendingLabel}
        savedLabel={savedLabel}
        salvar={salvar}
        pending={plain.pending}
        disabled={plain.disabled}
      />
    </Reserva>
  );
}
