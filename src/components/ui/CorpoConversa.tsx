"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { GlassFill } from "./GlassFill";

/**
 * Campo de mensagem em uma peça só: anexos, texto e Enviar no mesmo corpo de vidro. Só use se `useGlass()`.
 * Dentro de um `.campo-preso` (preso no fim da rolagem): quando o campo cresce e a conversa está no fim, ela sobe junto,
 * para a última mensagem não ficar atrás dele.
 */
export function CorpoConversa({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const preso = ref.current?.closest<HTMLElement>(".campo-preso");
    const rolagem = preso?.parentElement;
    if (!preso || !rolagem || typeof ResizeObserver === "undefined") return;
    let noFim = true;
    const rolou = () => {
      noFim = rolagem.scrollHeight - rolagem.scrollTop - rolagem.clientHeight < 24;
    };
    const cresceu = new ResizeObserver(() => {
      if (noFim) rolagem.scrollTop = rolagem.scrollHeight;
    });
    rolagem.addEventListener("scroll", rolou, { passive: true });
    cresceu.observe(preso);
    return () => {
      rolagem.removeEventListener("scroll", rolou);
      cresceu.disconnect();
    };
  }, []);
  return (
    <div ref={ref} data-glass-host="" className="corpo-conversa relative flex w-full items-end gap-0.5">
      <GlassFill kind="clear" parado />
      {children}
    </div>
  );
}
