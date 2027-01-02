/**
 * Onde o mascote fica no palco da entrada (login, cadastro e primeiro acesso). Só contas: nenhuma tela aqui.
 * `cena`: inteiro, sem folha · `espia`: atrás da folha, com as mãos na borda · `senta`: em cima da folha, à direita.
 */
export type Pose = "cena" | "espia" | "senta";

/** `x` e `y` do pé do mascote, em px; `s` = escala sobre o desenho de 236 px. */
export type Lugar = { x: number; y: number; s: number };

/** Lado do desenho do mascote, em px. */
const DESENHO = 236;
/** Menor que isto o mascote vira um borrão: numa tela baixa demais ele sai, em vez de cobrir o título. */
const PISO_ESCALA = 0.25;
/** Espaço mínimo entre o alto da tela e o alto da folha (título e barra de passos). */
const RESERVA_TOPO = 210;
/** Abaixo do título, o que fica à vista para a cabeça do mascote aparecer por trás da folha. */
const CABECA = 76;
const TETO_MINIMO = 320;

export function lugarDoMascote(d: {
  pose: Pose;
  largura: number;
  altura: number;
  /** Altura medida da folha. */
  folha: number;
  /** Altura do rodapé quando não há folha (pose `cena`). */
  acoes: number;
  /** Onde o título e o texto terminam: o mascote nunca passa por cima deles. */
  titulo?: number;
  /** Só na `cena`: no meio do espaço entre o título e os botões, em vez de logo acima deles. */
  centro?: boolean;
}): Lugar {
  const { pose, largura, altura, folha, acoes, titulo = 0, centro = false } = d;
  const cabe = (pe: number, teto: number) => {
    const s = Math.min(teto, (pe - titulo - 8) / DESENHO);
    return s < PISO_ESCALA ? 0 : s;
  };
  if (pose === "espia") {
    const y = altura - folha + 34;
    return { x: largura / 2, y, s: cabe(y, 0.86) };
  }
  if (pose === "senta") return { x: largura - 82, y: altura - folha + 7, s: 0.52 };
  const y = altura - acoes - 26;
  const s = cabe(y, 1);
  return { x: largura / 2, y: centro ? Math.min(y, (titulo + altura - acoes + DESENHO * s) / 2) : y, s };
}

/**
 * Altura máxima da folha: o que sobra abaixo do título; por cima disso, ela rola por dentro. `titulo` é onde o texto
 * termina, já com o recorte do alto do aparelho: nem numa tela baixa a folha passa por cima dele.
 */
export function tetoDaFolha(altura: number, titulo = 0): number {
  const piso = Math.min(TETO_MINIMO, altura - titulo - 16);
  return Math.max(piso, altura - Math.max(RESERVA_TOPO, titulo + CABECA));
}
