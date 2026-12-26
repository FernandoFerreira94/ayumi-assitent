"use client";

import { lazy } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { Reserva } from "@/components/ui/Reserva";

const GlassCounter = lazy(() => import("@/components/liquid-glass/glass-counter").then((m) => ({ default: m.GlassCounter })));

/** Número que rola até o valor novo (só com a chave). `children` é o texto de hoje: vale sem a chave e enquanto carrega. */
export function Contador({ value, format, children }: { value: number; format?: Intl.NumberFormatOptions; children: React.ReactNode }) {
  if (!useGlass()) return children;
  return (
    <Reserva fallback={children}>
      <GlassCounter value={value} follow locales="pt-BR" format={format} />
    </Reserva>
  );
}
