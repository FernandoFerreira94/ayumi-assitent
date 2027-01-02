"use client";

import { ViewTransition } from "react";
import { useMenu } from "./menu";
import { useDuetConta } from "./useDuet";

/**
 * A página que entra e sai com movimento. Quem decide o desenho é o CSS (`html[data-rumo]`, em duet.css).
 * O invólucro é o mesmo com ou sem a chave: trocar de invólucro remontaria a tela inteira.
 */
export function PaginaMovel({ children }: { children: React.ReactNode }) {
  // Menu aberto: a tela troca parada e o palco é que se move. Duas animações sobre a mesma página se atropelam
  const { aberto } = useMenu();
  const on = useDuetConta() && !aberto;
  return (
    <ViewTransition enter={on ? "pagina-ent" : "none"} exit={on ? "pagina-sai" : "none"} default="none">
      <div className="pagina-vt">{children}</div>
    </ViewTransition>
  );
}
