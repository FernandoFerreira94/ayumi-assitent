"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { useDespedida } from "./despedida";
import { GlassFill } from "./GlassFill";
import { seguirVidro } from "./seguirVidro";

/**
 * Pergunta curta que nasce do botão tocado (prancha 12). Fica acima dele (ou abaixo, se não couber), sem cobri-lo, por cima da gaveta (popover do navegador),
 * para não ser cortada; em navegador sem popover, fica dentro do pai `relative`. O foco começa no último botão ("Voltar").
 * Fecha com Esc (sem fechar a gaveta em volta) e com um toque fora, que só fecha: não aciona o que está embaixo.
 */
export function Folhinha({
  id,
  ancora,
  onClose,
  className = "",
  foco: alvo,
  children,
}: {
  id: string;
  /** Botão de onde ela nasce. */
  ancora: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  className?: string;
  /** Seletor de onde o foco começa; sem ele, o último botão. */
  foco?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDespedida(ref);
  useLayoutEffect(() => {
    const el = ref.current;
    const botao = ancora.current;
    if (!el || !botao) return;
    const foco = () => (alvo ? el.querySelector<HTMLElement>(alvo) : Array.from(el.querySelectorAll("button")).at(-1))?.focus({ preventScroll: true });
    if (!el.showPopover) return foco();
    el.popover = "manual";
    el.showPopover();
    /** Altura dela no espaço `cabe`: se não couber, encolhe os respiros e, em último caso, rola por dentro. */
    const caber = (cabe: number) => {
      el.removeAttribute("data-justa");
      el.style.removeProperty("--cabe");
      if (el.offsetHeight <= cabe) return el.offsetHeight;
      el.setAttribute("data-justa", "");
      el.style.setProperty("--cabe", `${cabe}px`);
      return el.offsetHeight;
    };
    const posicionar = () => {
      const b = botao.getBoundingClientRect();
      const w = el.offsetWidth;
      const left = Math.max(12, Math.min(b.right - w, window.innerWidth - w - 12));
      // 6 px do botão e 12 px da borda da tela. Acima, se couber; senão, do lado com mais espaço. Nunca cobre o botão
      const [acima, abaixo] = [b.top - 18, window.innerHeight - b.bottom - 18];
      const h = caber(Math.max(acima, abaixo));
      const top = h <= acima ? b.top - h - 6 : b.bottom + 6;
      Object.assign(el.style, { position: "fixed", right: "auto", bottom: "auto", left: `${left}px`, top: `${top}px` });
      el.style.transformOrigin = `${b.left + b.width / 2 - left}px ${b.top + b.height / 2 - top}px`;
    };
    posicionar();
    foco();
    // Tocou enquanto a gaveta ainda subia: acompanha o botão até ele ficar 0,7 s parado
    let fim = performance.now() + 700;
    let onde = botao.getBoundingClientRect().top;
    let quadro = requestAnimationFrame(function seguir() {
      posicionar();
      const agora = botao.getBoundingClientRect().top;
      if (agora !== onde) fim = performance.now() + 700;
      onde = agora;
      if (performance.now() < fim) quadro = requestAnimationFrame(seguir);
    });
    // Rolar por dentro dela não a move
    const rolou = (e: Event) => {
      if (!(e.target instanceof Node && el.contains(e.target))) posicionar();
    };
    window.addEventListener("scroll", rolou, true);
    window.addEventListener("resize", posicionar);
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener("scroll", rolou, true);
      window.removeEventListener("resize", posicionar);
    };
  }, [ancora, alvo]);
  const fechar = useEffectEvent(onClose);
  useEffect(() => {
    seguirVidro(ref.current);
    // window na captura: chega antes do Esc da gaveta, que escuta no document
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      fechar();
    };
    const toque = (e: MouseEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      e.stopPropagation();
      e.preventDefault();
      fechar();
    };
    window.addEventListener("keydown", tecla, true);
    window.addEventListener("click", toque, true);
    return () => {
      window.removeEventListener("keydown", tecla, true);
      window.removeEventListener("click", toque, true);
    };
  }, []);
  return (
    <div ref={ref} id={id} data-glass-host="" className={`folhinha ${className}`}>
      <GlassFill kind="clear" parado />
      <div className="folhinha-corpo">{children}</div>
    </div>
  );
}
