"use client";

// Só a conta com a chave baixa este arquivo (React.lazy em quem usa).
// Primeiro: desliga a fusão entre vidros vizinhos antes de o kit desenhar
import "./vidro-motor";
import { GlassHoldButton } from "@/components/liquid-glass/glass-hold-button";
import { useTranslations } from "next-intl";

/** Segurar cerca de um segundo confirma; quem não consegue segurar toca duas vezes. */
export default function SegurarVidro({
  children,
  busy = false,
  busyLabel,
  disabled = false,
  againLabel,
  suave = false,
  onConfirm,
}: {
  children?: string;
  busy?: boolean;
  busyLabel?: string;
  disabled?: boolean;
  againLabel?: string;
  /** Fundo vermelho fraco já parado (cancelar horário); o forte vem ao segurar. */
  suave?: boolean;
  onConfirm: () => void;
}) {
  const t = useTranslations("ui");
  return (
    <GlassHoldButton
      onConfirm={onConfirm}
      disabled={busy || disabled}
      againLabel={againLabel ?? t("toqueExcluir")}
      fillClassName="bg-fail text-white"
      className={suave ? "segurar-excluir segurar-suave" : "segurar-excluir"}
    >
      {busy ? (busyLabel ?? t("excluindo")) : (children ?? t("segureExcluir"))}
    </GlassHoldButton>
  );
}
