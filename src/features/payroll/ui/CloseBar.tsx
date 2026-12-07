"use client";

import { endedText } from "../format";

/**
 * Barra roxa do topo da Gestão (prancha 1a): aparece quando o período de fechamento terminou. Só abre a folha;
 * quem fecha é o servidor, depois da conferência.
 */
export function CloseBar({ label, endedDaysAgo, onOpen }: { label: string; endedDaysAgo: number; onOpen: () => void }) {
  return (
    <section
      aria-label="Fechar período"
      className="flex items-center gap-3 rounded-[1.25rem] bg-primary px-4 py-3 text-on-primary shadow-lg"
    >
      <div className="min-w-0 flex-1">
        <p className="font-bold">Fechar {label}</p>
        <p className="text-xs font-semibold opacity-85">{endedText(endedDaysAgo)}</p>
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-11 shrink-0 items-center rounded-full bg-surface px-5 font-bold text-primary-text"
      >
        Fechar
      </button>
    </section>
  );
}
