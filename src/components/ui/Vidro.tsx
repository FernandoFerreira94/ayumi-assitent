"use client";

import { lazy } from "react";
import { Reserva } from "@/components/ui/Reserva";

const GlassLayer = lazy(() => import("./vidro-motor").then((m) => ({ default: m.GlassLayer })));

/** Metade da sombra que o motor põe por dentro do vidro claro: sobre a página clara ela deixava os botões cinza. */
const SUAVE = { inner: 0.45, reflection: 0.5, mirror: 0.5 };

/**
 * Corpo de vidro de um botão ou grupo: primeiro filho de um elemento com `data-glass-host` e a classe `vidro`.
 * O elemento tem o próprio fundo em CSS, que vale até o motor desenhar (e para sempre sem WebGL2).
 * Só use em tela que já conferiu `useGlass()`.
 */
export function Vidro({ roxo = false, parado = false }: { roxo?: boolean; parado?: boolean }) {
  return (
    <Reserva fallback={null}>
      {/* key: o motor não troca de material; ao marcar um chip, a peça nasce de novo */}
      <GlassLayer
        key={roxo ? "roxo" : "claro"}
        material={roxo ? "tinted" : "clear"}
        tint={roxo ? undefined : 0.35}
        optics={roxo ? undefined : SUAVE}
        swell={!parado}
        pull={false}
      />
    </Reserva>
  );
}
