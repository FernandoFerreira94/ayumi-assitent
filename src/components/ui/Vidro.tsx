"use client";

import { lazy, Suspense } from "react";

const GlassLayer = lazy(() => import("@/components/liquid-glass/glass-layer").then((m) => ({ default: m.GlassLayer })));

/**
 * Corpo de vidro de um botão ou grupo: primeiro filho de um elemento com `data-glass-host` e a classe `vidro`.
 * O elemento tem o próprio fundo em CSS, que vale até o motor desenhar (e para sempre sem WebGL2).
 * Só use em tela que já conferiu `useGlass()`.
 */
export function Vidro({ roxo = false, parado = false }: { roxo?: boolean; parado?: boolean }) {
  return (
    <Suspense fallback={null}>
      {/* key: o motor não troca de material; ao marcar um chip, a peça nasce de novo */}
      <GlassLayer
        key={roxo ? "roxo" : "claro"}
        material={roxo ? "tinted" : "clear"}
        tint={roxo ? undefined : 0.35}
        swell={!parado}
        pull={false}
      />
    </Suspense>
  );
}
