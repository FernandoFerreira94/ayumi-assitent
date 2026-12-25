import { COHESION } from "@/components/liquid-glass/engine";

// No app os botões passam uns por baixo dos outros ao rolar (o + da barra, por exemplo): a biblioteca fundiria os dois num corpo só
COHESION.on = false;

export { followGlass, GlassLayer } from "@/components/liquid-glass/glass-layer";
