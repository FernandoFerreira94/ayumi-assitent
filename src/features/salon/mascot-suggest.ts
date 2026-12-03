import { MASCOTS, type MascotGroup, type MascotKind } from "@/components/brand/mascots";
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
