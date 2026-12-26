"use client";

import { lazy, type ReactNode } from "react";
import { Reserva } from "./Reserva";

const GlassMagnifier = lazy(async () => {
  const [, m] = await Promise.all([import("./vidro-motor"), import("@/components/liquid-glass/glass-magnifier")]);
  return { default: m.GlassMagnifier };
});

/** Lente de vidro que se arrasta sobre uma imagem (Liquid Magnifier, prancha 9). Só use em tela que já conferiu `useGlass()`. */
export function Lupa({ children, label }: { children: ReactNode; label: string }) {
  return (
    <Reserva fallback={children}>
      <GlassMagnifier zoom={2} size={112} defaultPosition={{ x: 0.72, y: 0.3 }} label={label}>
        {children}
      </GlassMagnifier>
    </Reserva>
  );
}
