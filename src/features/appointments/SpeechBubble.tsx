import type { ReactNode } from "react";

/**
 * Balão de fala da Bolha no Painel: cantos arredondados como os demais componentes, borda em degradê girando
 * (cores do mascote) e rabinho no meio do lado esquerdo, apontando para a Bolha. A largura acompanha o texto
 * (até `max-w`), sem esticar.
 */
export function SpeechBubble({ children, onClick, label }: { children: ReactNode; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="speech-pop speech-glow pointer-events-auto relative ml-2 block w-fit max-w-[15rem] rounded-3xl px-[18px] py-3.5 text-left text-base font-semibold leading-snug [text-wrap:balance] [filter:drop-shadow(0_6px_12px_rgb(109_74_255/0.18))]"
    >
      <span
        aria-hidden="true"
        className="absolute -left-[9px] top-1/2 size-4 -translate-y-1/2 rotate-45 rounded-bl-[5px] border-b-2 border-l-2 border-[var(--m-rim-0)] bg-surface"
      />
      {children}
    </button>
  );
}
