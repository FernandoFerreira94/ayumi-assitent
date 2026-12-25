"use client";

import { useEffect, useRef } from "react";
import { GlassFill, useSurfaceGlass } from "@/components/ui/GlassFill";
import { seguirVidro } from "@/components/ui/seguirVidro";
import { useGlass } from "@/features/glass/useGlass";

/** Barra da meta: fina para todos; com a chave, um tubo com líquido que avança. */
export function GoalTube({ pct, reached }: { pct: number; reached: boolean }) {
  const glass = useGlass();
  const surface = useSurfaceGlass();
  const liquid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (surface) seguirVidro(liquid.current);
  }, [surface, pct]);
  const background = reached ? "var(--ok)" : "var(--primary)";
  return (
    <div
      role="progressbar"
      aria-label="Meta do mês"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className={glass ? "meta-tubo" : "h-1.5 overflow-hidden rounded-full bg-soft"}
    >
      {glass ? (
        <div
          ref={liquid}
          data-glass-host=""
          className="meta-liquido"
          style={{ width: `max(18px, ${pct}%)`, opacity: pct ? 1 : 0, background }}
        >
          {/* O vidro tingido é roxo: meta batida fica no verde do CSS */}
          {reached ? null : <GlassFill kind="action" parado />}
        </div>
      ) : (
        <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background }} />
      )}
    </div>
  );
}
