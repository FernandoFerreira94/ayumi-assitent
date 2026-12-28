import type { MascotMood } from "./Mascot";
import type { Objeto } from "./Receitas";

export type Dia = "normal" | "cheio" | "livre" | "fim";
export type Humor = { mood: MascotMood; objeto?: Objeto };

/** "cheio" só com atendimento e nenhum horário livre; sem saber as vagas (null), dia normal. */
export function diaDe(b: { active: number; allDone: boolean }, freeToday: string[] | null | undefined): Dia {
  if (b.allDone) return "fim";
  if (b.active === 0) return "livre";
  return freeToday?.length === 0 ? "cheio" : "normal";
}

/** Quem ganha: o dinheiro que entrou > o toque > a noite > como está o dia > a hora. `hora` null = ainda no servidor. */
export function humorAgora({ recebeu, toques, dia, hora }: { recebeu: boolean; toques: number; dia: Dia; hora: number | null }): Humor {
  if (recebeu) return { mood: "estrela", objeto: "moeda" };
  const noite = hora !== null && (hora >= 23 || hora < 5);
  if (toques) return noite && toques === 1 ? { mood: "alert" } : { mood: (["wink", "riso", "amor", "tonto"] as const)[Math.min(toques, 4) - 1] };
  if (hora === null) return { mood: "neutral" };
  if (noite) return { mood: "dormindo", objeto: "cobertor" };
  if (dia === "fim") return { mood: "orgulho", objeto: "festa" };
  if (dia === "cheio") return { mood: "estrela" };
  if (dia === "livre") return { mood: "relax", objeto: "agua" };
  if (hora < 8) return { mood: "sono", objeto: "cafe" };
  if (hora < 10) return { mood: "happy", objeto: "cafe" };
  if (hora >= 21) return { mood: "sono" };
  if (hora >= 18) return { mood: "relax" };
  return { mood: "neutral" };
}
