"use client";

import { GlassLayer } from "@/components/ui/vidro-motor";

/** Vidro da barra de baixo, com os valores da opção 2 aprovada. Primeiro filho do host. */
export default function BarGlass() {
  return <GlassLayer swell={false} tint={0.62} blur={5} />;
}
