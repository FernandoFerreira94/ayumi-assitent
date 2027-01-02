"use client";

import { ViewTransition } from "react";
import { useDuetConta } from "./useDuet";

/**
 * A página que entra e sai com movimento. Quem decide o desenho é o CSS (`html[data-rumo]`, em duet.css).
 * O invólucro é o mesmo com ou sem a chave: trocar de invólucro remontaria a tela inteira.
 */
export function PaginaMovel({ children }: { children: React.ReactNode }) {
  const on = useDuetConta();
  return (
    <ViewTransition enter={on ? "pagina-ent" : "none"} exit={on ? "pagina-sai" : "none"} default="none">
      <div className="pagina-vt">{children}</div>
    </ViewTransition>
  );
}
