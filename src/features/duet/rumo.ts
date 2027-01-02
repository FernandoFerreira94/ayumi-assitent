/** Para que lado uma página vai quando a pessoa troca de tela. Função pura: quem mede e anima é o `mover`. */
export type Rumo = "frente" | "volta" | "cresce" | "encolhe" | "entra" | "sai" | "troca";

/** O que foi tocado, na régua da janela: a página nasce dali e volta para ali. */
export type Origem = { l: number; t: number; w: number; h: number; r: number };

/** Abas da barra, da esquerda para a direita. */
export const ABAS: readonly string[] = ["/conversa", "/agenda", "/calendario", "/clientes"];
/** O círculo à direita da barra (a recepção abre o caixa dela). */
export const CIRCULOS: readonly string[] = ["/financeiro", "/meu-caixa"];

export const ehRaiz = (path: string) => ABAS.includes(path) || CIRCULOS.includes(path);

export function rumoDe({ de, para, por }: { de: string; para: string; por: "barra" | "menu" | "conteudo" }): Rumo {
  if (por === "menu") return "troca";
  if (CIRCULOS.includes(para)) return "cresce";
  const [i, j] = [ABAS.indexOf(de), ABAS.indexOf(para)];
  if (i >= 0 && j >= 0) return j > i ? "frente" : "volta";
  if (j >= 0 && CIRCULOS.includes(de)) return "encolhe";
  return por === "barra" ? "sai" : "cresce";
}

export const rumoDaVolta = (ida: Rumo | undefined): Rumo => (ida === "cresce" ? "encolhe" : "sai");
