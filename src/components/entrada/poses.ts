/**
 * Onde o mascote fica no palco da entrada (login, cadastro e primeiro acesso). Só contas: nenhuma tela aqui.
 * `cena`: inteiro, sem folha · `espia`: atrás da folha, com as mãos na borda · `senta`: em cima da folha, à direita.
 */
export type Pose = "cena" | "espia" | "senta";

/** `x` e `y` do pé do mascote, em px; `s` = escala sobre o desenho de 236 px. */
export type Lugar = { x: number; y: number; s: number };

/** Escala mínima do mascote inteiro numa tela baixa (ele encolhe para caber acima dos botões). */
const PISO_ESCALA = 0.5;
/** Espaço mínimo entre o alto da tela e o alto da folha (título e barra de passos). */
const RESERVA_TOPO = 210;
const TETO_MINIMO = 320;

export function lugarDoMascote(d: {
  pose: Pose;
  largura: number;
  altura: number;
  /** Altura medida da folha. */
  folha: number;
  /** Altura do rodapé quando não há folha (pose `cena`). */
  acoes: number;
}): Lugar {
  const { pose, largura, altura, folha, acoes } = d;
  if (pose === "espia") return { x: largura / 2, y: altura - folha + 34, s: 0.86 };
  if (pose === "senta") return { x: largura - 82, y: altura - folha + 7, s: 0.52 };
  const y = altura - acoes - 26;
  return { x: largura / 2, y, s: Math.max(PISO_ESCALA, Math.min(1, (y - 250) / 215)) };
}

/** Altura máxima da folha: o que sobra abaixo do título; por cima disso, ela rola por dentro. */
export function tetoDaFolha(altura: number): number {
  return Math.max(TETO_MINIMO, altura - RESERVA_TOPO);
}
