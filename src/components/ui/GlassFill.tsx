"use client";

import { lazy, useSyncExternalStore } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { Reserva } from "@/components/ui/Reserva";

const GlassLayer = lazy(() => import("./vidro-motor").then((m) => ({ default: m.GlassLayer })));

/** Vidro claro da prancha: quase branco, com o contorno lavanda que o separa do fundo. */
export const CLEAR = {
  shadow: 0.35,
  inner: 0.2,
  reflection: 0.2,
  caustic: 0.2,
  mirror: 0.25,
  outlineColor: "#8b78e6",
  outlineAlpha: 0.75,
  outlineWidth: 1,
};

const OPAQUE = "(prefers-reduced-transparency: reduce), (prefers-contrast: more)";
const subscribe = (l: () => void) => {
  const media = window.matchMedia?.(OPAQUE);
  media?.addEventListener("change", l);
  return () => media?.removeEventListener("change", l);
};

/** Conta com a chave e sem pedir menos transparência ou mais contraste: aí a superfície pode ser de vidro. */
export function useSurfaceGlass() {
  const on = useGlass();
  const opaque = useSyncExternalStore(subscribe, () => on && !!window.matchMedia?.(OPAQUE).matches, () => false);
  return on && !opaque;
}

/**
 * Vidro por baixo do conteúdo: primeiro filho de um elemento com data-glass-host, que mantém o fundo do CSS
 * até o motor desenhar (e para sempre sem WebGL2). Sem a chave, nada é baixado.
 * `parado`: cartão, que não incha quando se toca num botão dentro dele e desfoca o texto que passa por trás.
 * `slack`: folga para baixo de um cartão que cresce (o motor não refaz a tela a cada quadro).
 * Sem puxar (`pull`): o dedo que arrasta é da gaveta e da rolagem. Dentro de um <dialog>, só ele é refratado.
 */
export function GlassFill({
  kind,
  parado = false,
  slack,
}: {
  kind: "clear" | "action";
  parado?: boolean;
  slack?: { y: number; fixedWidth: true };
}) {
  if (!useSurfaceGlass()) return null;
  return (
    <Reserva fallback={null}>
      {kind === "clear" ? (
        <GlassLayer material="clear" tint={0.85} optics={CLEAR} blur={parado ? 6 : 0} slack={slack} swell={!parado} backdrop="dialog" pull={false} />
      ) : (
        <GlassLayer material="tinted" swell={!parado} backdrop="dialog" pull={false} />
      )}
    </Reserva>
  );
}
