"use client";

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { cloudPath } from "./cloud-path";

/** Espessura da borda em degradê, em px. */
const RIM = 2;

/**
 * Balão de fala em formato de nuvem, com a mesma borda em degradê girando (cores do mascote) e o mesmo
 * fundo de antes. A largura acompanha o texto (até `max-w`), sem esticar. As duas bolinhas apontam para a Bolha.
 */
export function CloudBubble({ children, onClick, label }: { children: ReactNode; onClick: () => void; label: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setSize({ w: el.offsetWidth, h: el.offsetHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rim = size ? { clipPath: `path('${cloudPath(size.w, size.h)}')` } : undefined;
  const fill = size
    ? { clipPath: `path('${cloudPath(size.w - 2 * RIM, size.h - 2 * RIM)}')` }
    : undefined;

  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-label={label}
      className="speech-pop pointer-events-auto relative ml-[36px] block w-fit max-w-[15rem] text-left text-base font-semibold leading-snug [filter:drop-shadow(0_6px_12px_rgb(109_74_255/0.22))]"
    >
      <span aria-hidden="true" className="speech-rim absolute inset-0" style={rim} />
      <span aria-hidden="true" className="absolute bg-surface" style={{ inset: RIM, ...fill }} />
      <span aria-hidden="true" className="speech-glow absolute -left-[20px] top-[58%] size-3.5 rounded-full" />
      <span aria-hidden="true" className="speech-glow absolute -left-[34px] top-[calc(58%+16px)] size-2.5 rounded-full" />
      <span className="relative block px-[22px] py-[18px] [text-wrap:balance]">{children}</span>
    </button>
  );
}
