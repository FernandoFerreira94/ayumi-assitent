"use client";

import { useEffect, useRef } from "react";
import { useCloseOnHide } from "@/lib/use-close-on-hide";

const OPEN_EVENT = "bubbly:atalhos";

/** Abre a lista de atalhos de onde for (tecla ? em Shortcuts, item do menu do avatar). */
export function openShortcutsHelp() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** Mesmas teclas de `lib/shortcuts.ts`. Teclas trocadas lá precisam trocar aqui. */
const ROWS: { label: string; keys: string[] }[] = [
  { label: "Novo agendamento", keys: ["N"] },
  { label: "Buscar no Bubbly", keys: ["Ctrl", "K"] },
  { label: "Buscar nesta tela", keys: ["/"] },
  { label: "Dia anterior / seguinte (Painel)", keys: ["←", "→"] },
  { label: "Voltar para hoje (Painel)", keys: ["T"] },
  { label: "Ver esta lista", keys: ["?"] },
];

/** Diálogo "Atalhos do teclado" (tablet e desktop). Montado uma vez, no menu lateral. */
export function ShortcutsDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  useCloseOnHide(ref);

  useEffect(() => {
    const open = () => {
      const el = ref.current;
      if (el && !el.open) el.showModal();
    };
    window.addEventListener(OPEN_EVENT, open);
    return () => window.removeEventListener(OPEN_EVENT, open);
  }, []);

  const close = () => ref.current?.close();

  return (
    <dialog
      ref={ref}
      aria-labelledby="atalhos-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="notif-dialog"
    >
      <div className="notif-panel grid w-[min(92vw,420px)] gap-3 rounded-[28px] p-6">
        <h2 id="atalhos-title" className="text-xl font-bold">
          Atalhos do teclado
        </h2>
        <dl className="grid">
          {ROWS.map((r) => (
            <div
              key={r.label}
              className="flex items-center justify-between gap-3 border-b border-line py-2.5 last:border-0"
            >
              <dt className="text-[15px] font-semibold">{r.label}</dt>
              <dd className="flex gap-1">
                {r.keys.map((k) => (
                  <kbd key={k} className="kbd-key">
                    {k}
                  </kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
        <button
          type="button"
          autoFocus
          onClick={close}
          className="min-h-11 rounded-full border border-line bg-surface font-bold"
        >
          Fechar
        </button>
      </div>
    </dialog>
  );
}
