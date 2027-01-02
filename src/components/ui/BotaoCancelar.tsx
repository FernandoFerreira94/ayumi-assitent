"use client";

import { lazy } from "react";
import { Reserva } from "@/components/ui/Reserva";
import { useGlass } from "@/features/glass/useGlass";
import { useTranslations } from "next-intl";

const SegurarVidro = lazy(() => import("@/components/ui/SegurarVidro"));

/**
 * O botão que confirma um cancelamento. No vidro é de segurar (vermelho fraco, forte enquanto segura): o botão
 * vermelho comum vira vidro e o texto branco some. Sem o vidro, ou se a peça não baixar, é o vermelho de sempre.
 */
export function BotaoCancelar({
  label,
  busy = false,
  busyLabel,
  disabled = false,
  onConfirm,
  className,
}: {
  label: string;
  busy?: boolean;
  busyLabel?: string;
  disabled?: boolean;
  onConfirm: () => void;
  className: string;
}) {
  const t = useTranslations("ui");
  const glass = useGlass();
  // `<button>` comum: o Botao poria vidro claro por cima do vermelho (vale se a peça de segurar não baixar)
  const comum = (
    <button
      type="button"
      disabled={busy || disabled}
      aria-busy={busy}
      onClick={onConfirm}
      className={`${className} bg-fail text-white`}
    >
      {busy ? (busyLabel ?? label) : label}
    </button>
  );
  if (!glass) return comum;
  return (
    <Reserva fallback={<div className="skel h-13 w-full rounded-2xl" />} failed={comum}>
      <SegurarVidro
        suave
        busy={busy}
        busyLabel={busyLabel ?? t("cancelando")}
        disabled={disabled}
        againLabel={t("toqueCancelar")}
        onConfirm={onConfirm}
      >
        {t("segurarPara", { acao: `${label.charAt(0).toLowerCase()}${label.slice(1)}` })}
      </SegurarVidro>
    </Reserva>
  );
}
