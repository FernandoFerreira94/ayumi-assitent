import { useLayoutEffect, type RefObject } from "react";
import { useGlass } from "@/features/glass/useGlass";

/** A folha do vaul sai em 500 ms; o alerta e a folhinha, em menos. */
const SAI_MS = 500;

/**
 * Peça que a tela tirou de uma vez, ainda aberta: volta só como desenho, faz a animação de fechar e some. O React já a
 * soltou, então mexer nela não atrapalha ninguém; `inert` tira do teclado e do leitor de tela.
 */
function despede(el: HTMLElement) {
  if (el.isConnected || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  el.inert = true;
  el.ariaHidden = "true";
  el.dataset.state = "closed";
  el.dataset.saindo = "";
  // Fora da camada do navegador o <dialog> e o popover só aparecem assim
  el.removeAttribute("popover");
  if (el instanceof HTMLDialogElement) el.setAttribute("open", "");
  document.body.append(el);
  setTimeout(() => el.remove(), SAI_MS);
}

/**
 * Só no Liquid Glass: se a peça for desmontada sem ter fechado (`{pedido ? <Folha open /> : null}`), ela ainda sai com a
 * animação. A que fechou sozinha já fez a dela.
 */
export function useDespedida(ref: RefObject<HTMLElement | null>, fechada: (el: HTMLElement) => boolean = () => false) {
  const glass = useGlass();
  useLayoutEffect(() => {
    if (!glass) return;
    const el = ref.current;
    return () => {
      // Lido agora, com a peça ainda na tela; conferido depois que o React a tirou (ou só escondeu a tela)
      if (el && !fechada(el)) queueMicrotask(() => despede(el));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `fechada` é sempre a mesma pergunta
  }, [glass, ref]);
}
