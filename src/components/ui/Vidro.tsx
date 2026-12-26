"use client";

import { lazy } from "react";
import { Reserva } from "@/components/ui/Reserva";
import { CLEAR } from "./GlassFill";

const GlassLayer = lazy(() => import("./vidro-motor").then((m) => ({ default: m.GlassLayer })));

/**
 * Corpo de vidro de um botão ou grupo: primeiro filho de um elemento com `data-glass-host` e a classe `vidro`.
 * O elemento tem o próprio fundo em CSS, que vale até o motor desenhar (e para sempre sem WebGL2).
 * `claro`: quase branco com contorno lavanda, igual aos cartões, sem a sombra cinza por dentro.
 * Só use em tela que já conferiu `useGlass()`.
 */
export function Vidro({
  roxo = false,
  parado = false,
  claro = false,
}: {
  roxo?: boolean;
  parado?: boolean;
  claro?: boolean;
}) {
  return (
    <Reserva fallback={null}>
      {/* key: o motor não troca de material; ao marcar um chip, a peça nasce de novo */}
      <GlassLayer
        key={roxo ? "roxo" : "claro"}
        material={roxo ? "tinted" : "clear"}
        tint={roxo ? undefined : claro ? 0.85 : 0.35}
        optics={claro && !roxo ? CLEAR : undefined}
        swell={!parado}
        pull={false}
      />
    </Reserva>
  );
}
