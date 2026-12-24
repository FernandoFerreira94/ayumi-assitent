"use client";

import { GlassLayer, type GlassOptics } from "@/components/liquid-glass/glass-layer";

/** Óptica do Liquid Dialog (glass-card + glass-dialog do kit), com o vidro clareado da prancha aprovada. */
const OPTICS: GlassOptics = {
  bendMode: "radial",
  borderColor: "#000000",
  borderAlpha: 0.08,
  borderWidth: 0.3,
  frostMix: 0.89,
  frostEdge: 1.15,
  saturation: 1.5,
  bendDepth: 0.7,
  bendCurve: 12,
  dispersion: 0,
  light: 0,
  cursorLight: false,
  shadow: 0,
};

/** Vidro do alerta. Primeiro filho do painel com data-glass-host. */
export default function DialogGlass() {
  return <GlassLayer swell={false} tint={0.88} blur={10.25} optics={OPTICS} />;
}
