"use client";

import { useId, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Botao } from "@/components/ui/Botao";
import { BotaoCancelar } from "@/components/ui/BotaoCancelar";

/**
 * Confirmação de cancelar, remarcar ou salvar com a opção "Avisar o cliente no WhatsApp". A caixa nasce sempre
 * desmarcada: mensagem indevida não sai por esquecimento, a dona marca só quando quer avisar. Um único botão
 * confirma e entrega o valor da caixa. O foco começa no "Voltar".
 */
export function NotifyAsk({
  title,
  text,
  confirmLabel,
  onConfirm,
  onBack,
  backLabel = "Voltar",
  checkboxLabel = "Avisar o cliente no WhatsApp",
  danger = false,
  busy = false,
}: {
  title: string;
  text?: string;
  confirmLabel: string;
  onConfirm: (notify: boolean) => void;
  onBack: () => void;
  backLabel?: string;
/** `null` = nada a avisar (sem telefone ou horário que passou): sem a caixa, `onConfirm` recebe false. */
  checkboxLabel?: string | null;
  /** Cancelar: botão vermelho; no vidro, de segurar. */
  danger?: boolean;
  busy?: boolean;
}) {
  const id = useId();
  const [notify, setNotify] = useState(false);
  const btn = "flex min-h-13 items-center justify-center gap-2 rounded-full px-5 text-base font-bold disabled:opacity-60";
  return (
    <div
      role="alertdialog"
      aria-labelledby={`${id}-t`}
      aria-describedby={text ? `${id}-d` : undefined}
      aria-busy={busy}
      className="grid gap-3"
    >
      <div className={`grid gap-0.5 rounded-2xl px-4 py-3 ${danger ? "bg-fail-bg text-fail" : "bg-soft text-fg"}`}>
        <p id={`${id}-t`} className="text-base font-bold">
          {title}
        </p>
        {text ? (
          <p id={`${id}-d`} className="text-base font-semibold">
            {text}
          </p>
        ) : null}
      </div>
      {checkboxLabel === null ? null : (
      <label className="flex min-h-13 cursor-pointer items-center gap-3 rounded-2xl bg-soft px-4 py-3 text-base font-semibold">
        <input
          type="checkbox"
          checked={notify}
          disabled={busy}
          onChange={(e) => setNotify(e.target.checked)}
          className="size-6 shrink-0 accent-[var(--primary)]"
        />
        <Icon name="chat" size={20} />
        <span>{checkboxLabel}</span>
      </label>
      )}
      <div className="grid gap-2">
        {danger ? (
          <BotaoCancelar label={confirmLabel} busy={busy} onConfirm={() => onConfirm(notify)} className={btn} />
        ) : (
          <Botao type="button" disabled={busy} onClick={() => onConfirm(notify)} className={`${btn} btn-tint`}>
            {confirmLabel}
          </Botao>
        )}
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
