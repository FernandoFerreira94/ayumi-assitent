"use client";

import { useEffect, useRef } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { GlassFill, useSurfaceGlass } from "./GlassFill";
import { seguirVidro } from "./seguirVidro";

/** Barra de andamento: `className` é a barra de hoje; com a chave, um tubo com líquido que avança. */
export function Tubo({
  label,
  now,
  max,
  pct,
  color,
  roxo,
  className,
  fino = false,
}: {
  label: string;
  now: number;
  max: number;
  /** Largura do líquido, 0 a 100. */
  pct: number;
  color: string;
  /** O vidro tingido é sempre roxo: nas outras cores o líquido fica só no CSS. */
  roxo: boolean;
  className: string;
  /** Barra de linha de lista: tubo baixo. */
  fino?: boolean;
}) {
  const glass = useGlass();
  const surface = useSurfaceGlass();
  const liquid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (surface) seguirVidro(liquid.current);
  }, [surface, pct]);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={now}
      className={glass ? (fino ? "meta-tubo fino" : "meta-tubo") : className}
    >
      {glass ? (
        <div
          ref={liquid}
          data-glass-host=""
          className="meta-liquido"
          style={{ width: `max(${fino ? 8 : 18}px, ${pct}%)`, opacity: pct ? 1 : 0, background: color }}
        >
          {roxo ? <GlassFill kind="action" parado /> : null}
        </div>
      ) : (
        <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: color }} />
      )}
    </div>
  );
}
