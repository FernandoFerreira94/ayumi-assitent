"use client";

import { GlassLayer } from "@/components/liquid-glass/glass-layer";

/** Vidro da barra de baixo e do botão +, com os valores da opção 2 aprovada. Primeiro filho do host. */
export default function BarGlass({ part }: { part: "bar" | "plus" }) {
  return part === "bar" ? <GlassLayer swell={false} tint={0.62} blur={5} /> : <GlassLayer material="tinted" />;
}
