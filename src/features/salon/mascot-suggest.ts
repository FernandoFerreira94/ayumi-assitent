import { MASCOT_GROUPS, MASCOTS, type MascotGroup, type MascotKind } from "@/components/brand/mascots";
import type { Segment } from "./schema";

type Tab = Exclude<MascotGroup, "padrao">;

/**
 * Aba que o seletor de mascote abre. Vale o mascote atual quando não é a Bolha.
 * Com a Bolha, barbearia abre em Masculino e o resto em Animais: o segmento não diz o gênero de quem atende.
 */
export function suggestedTab(current: MascotKind, segments: readonly Segment[] = []): Tab {
  const group = MASCOTS.find((m) => m.id === current)?.group;
  if (group && group !== "padrao") return group;
  return segments.includes("barbeiro") ? "masculino" : "animais";
}

/** Mascote que a tela "Seu assistente" já mostra escolhido: barbearia com a Bolha começa no Topete, o rosto da barbearia. */
export function suggestedMascot(current: MascotKind, segments: readonly Segment[] = []): MascotKind {
  return current === "bolha" && segments.includes("barbeiro") ? "topete" : current;
}

/** Quantos aparecem antes de "Ver todos". */
const POUCOS = 6;

/** Os primeiros da tela "Seu assistente": a Bolha, a sugestão do segmento e um de cada grupo, em rodízio, até completar. */
export function firstMascots(segments: readonly Segment[] = []): MascotKind[] {
  const ids: MascotKind[] = [...new Set<MascotKind>(["bolha", suggestedMascot("bolha", segments)])];
  const grupos = MASCOT_GROUPS.map((g) => MASCOTS.filter((m) => m.group === g.id && !ids.includes(m.id)));
  for (let i = 0; ids.length < POUCOS; i++) {
    const m = grupos[i % grupos.length]![Math.floor(i / grupos.length)];
    if (m) ids.push(m.id);
  }
  return ids;
}
