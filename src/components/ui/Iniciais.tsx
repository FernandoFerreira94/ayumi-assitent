"use client";

import { useGlass } from "@/features/glass/useGlass";
import { Vidro } from "./Vidro";

/**
 * Iniciais da conta (topo do celular, menus). Sem a chave, só o texto dentro de quem chama; com ela, uma conta de vidro
 * roxo dentro do aro claro de quem chama (`.avatar`, `.sidenav-avatar`). `vivo` falso: menu fechado, não desenha.
 */
export function Iniciais({ children, vivo = true }: { children: string; vivo?: boolean }) {
  if (!useGlass()) return children;
  return (
    <span data-glass-host="" className="avatar-vidro">
      {vivo ? <Vidro roxo parado /> : null}
      <span className="relative">{children}</span>
    </span>
  );
}
