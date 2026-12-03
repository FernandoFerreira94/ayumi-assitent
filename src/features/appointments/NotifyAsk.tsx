"use client";

import { useId } from "react";
import { Icon } from "@/components/ui/Icon";

/**
 * Pergunta "Avisar a cliente no WhatsApp?" na hora de cancelar ou remarcar. Nada vai marcado: a dona escolhe
 * Avisar ou Não avisar a cada vez (mensagem indevida não sai por esquecimento). O foco começa no "Voltar".
 */
export function NotifyAsk({
  title,
  text,
  yesLabel,
  noLabel,
  onYes,
  onNo,
  onBack,
  backLabel = "Voltar",
  danger = false,
  busy = false,
  preferNo = false,
}: {
  title: string;
  text?: string;
  yesLabel: string;
  noLabel: string;
  onYes: () => void;
  onNo: () => void;
  onBack: () => void;
  backLabel?: string;
  /** Cancelar: botões em vermelho. */
  danger?: boolean;
  busy?: boolean;
  /** "Não avisar" em destaque e primeiro (ex.: horário que a cliente já conhece). */
  preferNo?: boolean;
}) {
  const id = useId();
  const btn = "flex min-h-13 items-center justify-center gap-2 rounded-full px-5 text-base font-bold disabled:opacity-60";
  const yesBtn = (
    <button
      key="yes"
      type="button"
      disabled={busy}
      onClick={onYes}
      className={`${btn} ${preferNo ? "btn-glass" : danger ? "bg-fail text-white" : "btn-tint"}`}
    >
      <Icon name="chat" size={18} />
      {yesLabel}
    </button>
  );
  const noBtn = (
    <button key="no" type="button" disabled={busy} onClick={onNo} className={`${btn} ${preferNo ? "btn-tint" : "btn-glass"}`}>
      {noLabel}
    </button>
  );
  return (
    <div
      role="alertdialog"
      aria-labelledby={`${id}-t`}
      aria-describedby={text ? `${id}-d` : undefined}
      aria-busy={busy}
      className="grid gap-3"
    >
      <div className={`flex items-start gap-3 rounded-2xl px-4 py-3 ${danger ? "bg-fail-bg text-fail" : "bg-soft text-fg"}`}>
        <Icon name="chat" size={20} />
        <div className="grid gap-0.5">
          <p id={`${id}-t`} className="font-bold">
            {title}
          </p>
          {text ? (
            <p id={`${id}-d`} className="text-sm font-semibold">
              {text}
            </p>
          ) : null}
        </div>
      </div>
      <div className="grid gap-2">
        {preferNo ? [noBtn, yesBtn] : [yesBtn, noBtn]}
        <button
          type="button"
          // Foco no "Voltar": um toque sem querer não cancela nem manda nada
          autoFocus
          disabled={busy}
          onClick={onBack}
          className={`${btn} min-h-11 text-primary-text`}
        >
          {backLabel}
        </button>
      </div>
    </div>
  );
}
