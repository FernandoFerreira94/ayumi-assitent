"use client";

import { lazy } from "react";
import { Reserva } from "@/components/ui/Reserva";

const GlassLayer = lazy(() => import("@/components/ui/vidro-motor").then((m) => ({ default: m.GlassLayer })));

/** Vidro claro dos menus (pranchas "menu lateral" e "cards do menu", 26/12): sombra leve e contorno lavanda. */
const OTICA = {
  shadow: 0.35,
  inner: 0.25,
  reflection: 0.3,
  caustic: 0.25,
  mirror: 0.3,
  outlineColor: "#8b78e6",
  outlineAlpha: 0.6,
  outlineWidth: 1,
};

/** Corpo do menu lateral inteiro: uma placa só, parada. Primeiro filho do `<nav data-glass-host>`. */
export const PainelVidro = () => (
  <Reserva fallback={null}>
    <GlassLayer material="clear" tint={0.7} optics={OTICA} blur={6} swell={false} pull={false} />
  </Reserva>
);

/** Corpo do "Novo agendamento": com os nomes à vista, o + fica na gota solta ao lado; recolhido, só a bola com o +. */
export const NovoVidro = ({ gota }: { gota: boolean }) => (
  <Reserva fallback={null}>
    <GlassLayer material="tinted" pull={false} droplet={gota ? "apart" : "none"} />
  </Reserva>
);

/** Corpo de um card do menu do celular: vidro claro; a tela atual, vidro roxo. O menu é um `<dialog>`: só ele é refratado. */
export const CardVidro = ({ on }: { on: boolean }) => (
  <Reserva fallback={null}>
    {/* key: o motor não troca de material */}
    <GlassLayer
      key={String(on)}
      material={on ? "tinted" : "clear"}
      tint={on ? undefined : 0.42}
      optics={on ? undefined : OTICA}
      backdrop="dialog"
      pull={false}
    />
  </Reserva>
);
