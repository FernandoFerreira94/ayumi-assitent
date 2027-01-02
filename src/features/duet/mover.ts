"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { rumoDaVolta, rumoDe, type Origem, type Rumo } from "./rumo";
import { duetAgora } from "./useDuet";

/** Movimento mais longo (640 ms) com a foto da tela e folga: depois disto a marca sai do <html>. */
const FIM_MS = 1300;
/** Link marcado que não trocou de tela (foi cancelado ou a rede parou). */
const DESISTE_MS = 8000;
/** Quanto a volta espera a rota anterior aparecer antes de seguir sem ela. */
const VOLTA_MS = 700;

const VARS = ["--o-l", "--o-t", "--o-k", "--o-ch", "--o-cr", "--y-sai"] as const;

type Passo = { para: string; rumo: Rumo; origem?: Origem };
/** Telas abertas por cima da aba atual, para a seta saber para onde a página encolhe. */
let pilha: Passo[] = [];
let pendente: Passo | null = null;
let relogio: ReturnType<typeof setTimeout> | undefined;
let trocou: (() => void) | null = null;

const raiz = () => document.documentElement;

/** Toque no meio de um movimento: o que estava andando termina na hora e o novo toque vale. */
function terminarAtual() {
  for (const a of document.getAnimations?.() ?? []) {
    const alvo = (a.effect as KeyframeEffect | null)?.pseudoElement;
    if (alvo?.startsWith("::view-transition")) a.finish();
  }
}

export function limpar() {
  clearTimeout(relogio);
  const h = raiz();
  delete h.dataset.rumo;
  delete h.dataset.rumoMao;
  VARS.forEach((v) => h.style.removeProperty(v));
}

/** Diz ao CSS como a próxima troca de tela se move. Sem marca a troca é seca, como hoje. */
export function marcar(rumo: Rumo, origem?: Origem) {
  terminarAtual();
  limpar();
  const h = raiz();
  const W = window.innerWidth || 1;
  const o = origem ?? { l: W / 2 - 30, t: window.innerHeight / 2 - 30, w: 60, h: 60, r: 30 };
  const k = Math.max(o.w / W, 0.02);
  h.dataset.rumo = rumo;
  h.style.setProperty("--o-l", `${o.l}px`);
  h.style.setProperty("--o-t", `${o.t}px`);
  h.style.setProperty("--o-k", String(k));
  h.style.setProperty("--o-ch", `${o.h / k}px`);
  h.style.setProperty("--o-cr", `${o.r / k}px`);
  h.style.setProperty("--y-sai", `${window.scrollY}px`);
  relogio = setTimeout(limpar, DESISTE_MS);
}

/** O elemento na régua da janela; fora da tela ou sem tamanho não serve de origem. */
export function origemDe(el: Element | null): Origem | undefined {
  const r = el?.getBoundingClientRect();
  if (!el || !r || !r.width || !r.height || r.bottom < 0 || r.top > window.innerHeight) return undefined;
  const raio = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 18;
  return { l: r.left, t: r.top, w: r.width, h: r.height, r: Math.min(raio, r.height / 2) };
}

/** O círculo da barra, mesmo recolhido: o Financeiro sempre volta para o canto dele. */
function origemDoCirculo(): Origem {
  const medida = origemDe(document.querySelector("[data-circulo]"));
  if (medida && medida.w > 40) return medida;
  return { l: window.innerWidth - 76, t: window.innerHeight - 82, w: 62, h: 62, r: 31 };
}

type Por = "barra" | "menu" | "conteudo";

/** Vai para `para` já: diz o rumo e de onde a página nasce. Quem navega por código chama antes do `push`. */
export function preparar(para: string, por: Por, tocado?: Element | null) {
  if (!duetAgora()) return;
  const rumo = rumoDe({ de: location.pathname, para, por });
  const origem =
    rumo === "encolhe" || (rumo === "cresce" && por === "barra")
      ? origemDoCirculo()
      : rumo === "cresce"
        ? origemDe(tocado?.closest("[data-origem]") ?? tocado ?? null)
        : undefined;
  pendente = { para, rumo, origem };
  // Pelo menu a tela troca parada, atrás dele; quem anda é o palco (Palco.tsx)
  if (rumo !== "troca") marcar(rumo, origem);
}

function aoTocar(e: MouseEvent) {
  if (!duetAgora() || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin || url.pathname === location.pathname) return;
  preparar(url.pathname, (link.closest<HTMLElement>("[data-mover]")?.dataset.mover ?? "conteudo") as Por, link);
}

/** Um por app: liga o toque nos links ao movimento e limpa a marca quando ele acaba. */
export function MoverHost() {
  const pathname = usePathname();
  const antes = useRef(pathname);
  useEffect(() => {
    document.addEventListener("click", aoTocar, true);
    return () => document.removeEventListener("click", aoTocar, true);
  }, []);
  useLayoutEffect(() => {
    if (antes.current === pathname) return;
    antes.current = pathname;
    trocou?.();
    if (pendente?.para === pathname) {
      if (pendente.rumo === "troca") pilha = [pendente];
      else if (pendente.rumo === "cresce" || pendente.rumo === "entra") pilha.push(pendente);
      else pilha = [];
    }
    pendente = null;
    if (!raiz().dataset.rumo) return;
    clearTimeout(relogio);
    const fim = (relogio = setTimeout(limpar, FIM_MS));
    // Onde o aparelho diz quando o movimento acabou, a marca sai na hora certa
    const vt = (document as { activeViewTransition?: ViewTransition | null }).activeViewTransition;
    const acabou = () => {
      if (relogio === fim) limpar();
    };
    vt?.finished.then(acabou, acabou);
  }, [pathname]);
  return null;
}

/**
 * A seta. O histórico do navegador não abre transição sozinho, então ela é aberta aqui: fotografa a tela, volta,
 * espera a anterior aparecer e anima. Sem suporte no aparelho, volta como sempre.
 */
export function voltarDuet(voltar: () => void, historico = true) {
  const topo = pilha.at(-1);
  const meu = topo?.para === location.pathname ? topo : undefined;
  if (meu) pilha.pop();
  if (!duetAgora() || typeof document.startViewTransition !== "function") return voltar();
  marcar(rumoDaVolta(meu?.rumo), meu?.origem);
  // Sem histórico a volta é um link comum: o React abre a transição, e duas ao mesmo tempo se cancelam
  if (!historico) return voltar();
  raiz().dataset.rumoMao = "antes";
  const vt = document.startViewTransition(
    () =>
      new Promise<void>((pronto) => {
        const segue = () => {
          trocou = null;
          clearTimeout(limite);
          // Um respiro para a rolagem da tela anterior voltar ao lugar antes da segunda foto
          setTimeout(() => {
            if (raiz().dataset.rumoMao) raiz().dataset.rumoMao = "depois";
            pronto();
          }, 30);
        };
        const limite = setTimeout(segue, VOLTA_MS);
        trocou = segue;
        voltar();
      }),
  );
  vt.finished.then(limpar, limpar);
}
