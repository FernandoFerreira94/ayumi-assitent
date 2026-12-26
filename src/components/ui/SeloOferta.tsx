"use client";

import { lazy } from "react";
import { Reserva } from "@/components/ui/Reserva";

const Badge = lazy(() =>
  // O motor primeiro: desliga a fusão entre vidros vizinhos antes de o kit desenhar
  import("./vidro-motor")
    .then(() => import("@/components/liquid-glass/glass-badge"))
    .then((m) => ({ default: m.GlassBadge })),
);

/**
 * Selo de oferta com o texto correndo dentro do vidro, no canto do cartão (o pai é `relative`). Chama muita atenção:
 * só para desconto, e poucos por tela. Quem pede menos movimento vê o texto parado. Só em tela que já conferiu `useGlass()`.
 */
export function SeloOferta({ children }: { children: string }) {
  return (
    <span className="pointer-events-none absolute -top-4 right-3">
      <Reserva fallback={<span className="sr-only">{children}</span>}>
        <Badge className="selo-oferta" speed={0.2}>
          {children}
        </Badge>
      </Reserva>
    </span>
  );
}
