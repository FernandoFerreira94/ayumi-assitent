"use client";

import { useEffect, useRef } from "react";
import { useDuet } from "./useDuet";
import { useMenu } from "./menu";

/** Fim da volta da página (.palco, 0,5 s): só então ela devolve a rolagem à janela. */
const VOLTA_MS = 540;

/**
 * Tudo o que recua quando o menu abre: a página, o topo e a barra (`casca`). Fechado não tem estilo nenhum, para não
 * mexer no que gruda nem na rolagem. Ao abrir, a janela para de rolar e a página continua rolada do mesmo jeito dentro dele.
 */
export function Palco({ children, casca }: { children: React.ReactNode; casca: React.ReactNode }) {
  const { aberto } = useMenu();
  const on = useDuet() && aberto;
  const rolagem = useRef<HTMLDivElement>(null);
  const foi = useRef(false);

  useEffect(() => {
    const h = document.documentElement;
    const el = rolagem.current;
    if (!el) return;
    if (on) {
      if (!h.dataset.palco) {
        const y = window.scrollY;
        h.dataset.palco = "perto";
        el.scrollTop = y;
        void el.offsetHeight; // o primeiro quadro é a página parada no lugar: dali ela anda
      }
      h.dataset.palco = "longe";
      foi.current = true;
      return;
    }
    if (!foi.current) return;
    foi.current = false;
    h.dataset.palco = "perto";
    const solta = () => {
      const y = el.scrollTop;
      delete h.dataset.palco;
      window.scrollTo({ top: y, behavior: "instant" });
    };
    const id = setTimeout(solta, VOLTA_MS);
    return () => {
      clearTimeout(id);
      // Reabriu no meio da volta: continua preso. Saiu da tela (troca de conta): solta
      if (!el.isConnected) delete h.dataset.palco;
    };
  }, [on]);

  return (
    <div className="palco" inert={on}>
      <div ref={rolagem} className="palco-rolagem">
        {children}
      </div>
      {casca}
    </div>
  );
}
