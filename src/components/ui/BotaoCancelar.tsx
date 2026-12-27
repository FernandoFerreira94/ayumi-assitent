"use client";

import { lazy } from "react";
import { Botao } from "@/components/ui/Botao";
import { Reserva } from "@/components/ui/Reserva";
import { useGlass } from "@/features/glass/useGlass";

const SegurarVidro = lazy(() => import("@/components/ui/SegurarVidro"));

/**
 * O botão que confirma um cancelamento. No vidro é de segurar (vermelho fraco, forte enquanto segura): o botão
 * vermelho comum vira vidro e o texto branco some. Sem o vidro, ou se a peça não baixar, é o vermelho de sempre.
 */
export function BotaoCancelar({
  label,
  busy = false,
  onConfirm,
  className,
}: {
  label: string;
  busy?: boolean;
  onConfirm: () => void;
  className: string;
}) {
  const glass = useGlass();
  const comum = (
    <Botao type="button" disabled={busy} onClick={onConfirm} className={`${className} bg-fail text-white`}>
      {label}
    </Botao>
  );
  if (!glass) return comum;
  return (
    <Reserva fallback={<div className="skel h-13 w-full rounded-2xl" />} failed={comum}>
      <SegurarVidro
        suave
        busy={busy}
        busyLabel="Cancelando…"
        againLabel="Toque de novo para cancelar"
        onConfirm={onConfirm}
      >
        {`Segure para ${label.charAt(0).toLowerCase()}${label.slice(1)}`}
      </SegurarVidro>
    </Reserva>
  );
}
