"use client";

import { cloneElement, lazy, useSyncExternalStore, type ReactElement } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { Reserva } from "@/components/ui/Reserva";

const GlassTooltip = lazy(() => import("@/components/liquid-glass/glass-tooltip").then((m) => ({ default: m.GlassTooltip })));

const MOUSE = "(hover: hover) and (pointer: fine)";
const subscribe = (l: () => void) => {
  const media = window.matchMedia?.(MOUSE);
  media?.addEventListener("change", l);
  return () => media?.removeEventListener("change", l);
};

/** Dica de vidro ao parar o mouse (só com a chave, só com mouse), no lugar do `title` do navegador. */
export function Dica({
  text,
  children,
  side = "bottom",
  className,
}: {
  text: string;
  children: ReactElement<{ title?: string; "aria-describedby"?: string }>;
  side?: "top" | "bottom";
  className?: string;
}) {
  const on = useGlass();
  const mouse = useSyncExternalStore(subscribe, () => !!window.matchMedia?.(MOUSE).matches, () => false);
  if (!on || !mouse) return children;
  const child = cloneElement(children, { title: undefined });
  return (
    <Reserva fallback={child}>
      <GlassTooltip text={text} side={side} className={className}>
        {child}
      </GlassTooltip>
    </Reserva>
  );
}
