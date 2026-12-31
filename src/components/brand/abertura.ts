import type { Lugar } from "@/components/entrada/poses";

/**
 * Abertura do app: o mascote do splash é entregue à tela que está por baixo (login, primeiro acesso ou Painel). Só
 * contas e buscas; a animação fica em `Splash.tsx`.
 */

/** Marca o mascote da tela que recebe o do splash. */
export const ALVO = "data-abertura-alvo";
/** Lado do desenho do mascote do splash, em px. */
export const DESENHO = 236;

/** Até aqui a bolha ainda está virando mascote e o nome aparecendo: ninguém sai antes. */
const MINIMO_MS = 2150;
/** Tela lenta: depois disto a abertura segue mesmo sem ela estar pronta. */
const MAXIMO_MS = 4200;

type Caixa = { left: number; width: number; bottom: number };

/** Lugar (pé, no meio) de um mascote já desenhado na tela. */
export const lugarDaCaixa = (c: Caixa): Lugar => ({ x: c.left + c.width / 2, y: c.bottom, s: c.width / DESENHO });

/**
 * De onde o mascote da tela parte para começar em cima do mascote do splash, nas medidas dele mesmo (`escala`: quanto
 * os pais já o encolhem). O destino é sempre `{ x: 0, y: 0, s: 1 }`: o lugar dele.
 */
export function emRelacao(splash: Caixa, alvo: Caixa, escala: number): Lugar {
  const a = lugarDaCaixa(splash);
  const b = lugarDaCaixa(alvo);
  return { x: (a.x - b.x) / escala, y: (a.y - b.y) / escala, s: a.s / b.s };
}

/** O mascote da tela que está à vista (no computador o do palco existe escondido). */
export function alvoDaAbertura(raiz: ParentNode = document): HTMLElement | null {
  for (const el of raiz.querySelectorAll<HTMLElement>(`[${ALVO}]`)) {
    const c = el.getBoundingClientRect();
    if (c.width > 0 && c.bottom > 0 && c.top < innerHeight) return el;
  }
  return null;
}

/** Já dá para entregar a tela? Espera a animação do começo e a página; nunca passa do máximo. */
export function podeSeguir(d: { passou: number; alvo: boolean; carregando: boolean }): boolean {
  if (d.passou < MINIMO_MS) return false;
  return d.alvo || !d.carregando || d.passou >= MAXIMO_MS;
}
