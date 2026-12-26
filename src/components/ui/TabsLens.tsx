"use client";

import { lazy, type ReactNode } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { Reserva } from "@/components/ui/Reserva";

const GlassLens = lazy(() => import("@/components/liquid-glass/glass-lens").then((m) => ({ default: m.GlassLens })));

/** Gota de vidro das abas: primeiro filho do contêiner (data-glass-host). Sem a chave, nada é baixado. */
export function TabsLens({ value }: { value: string }) {
  if (!useGlass()) return null;
  return (
    <Reserva fallback={null}>
      <GlassLens value={value} />
    </Reserva>
  );
}

/** Fundo da aba marcada: é a cor e o formato da gota. */
export function TabMark({ on }: { on: boolean }) {
  return useGlass() && on ? <span aria-hidden data-glass-highlight className="abas-marca" /> : null;
}

/** Ícone e texto por cima da gota. Sem a chave, o HTML é o de sempre. */
export function TabLabel({ children }: { children: ReactNode }) {
  return useGlass() ? <span className="relative z-20 inline-flex items-center gap-[inherit]">{children}</span> : children;
}
