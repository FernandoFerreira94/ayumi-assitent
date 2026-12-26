"use client";

import { createContext, useContext, type ComponentProps, type ElementType, type ReactNode } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { Botao } from "./Botao";
import { Vidro } from "./Vidro";

const NoGrupo = createContext(false);

/** Botões do canto do topo. Com a chave do vidro são uma peça só (Liquid Button Group, prancha 2); sem ela, soltos como sempre. */
export function GrupoTopo({ children }: { children: ReactNode }) {
  const glass = useGlass();
  return (
    <div
      data-glass-host={glass ? "" : undefined}
      className={glass ? "grupo-topo" : "flex items-center justify-end gap-2"}
    >
      {glass ? <Vidro claro /> : null}
      <NoGrupo value={glass}>{children}</NoGrupo>
    </div>
  );
}

/** Um dos botões do topo: dentro da peça de vidro ele não tem corpo próprio. */
export function BotaoTopo<C extends ElementType = "button">({
  className = "",
  ...props
}: { como?: C } & Omit<ComponentProps<C>, "como">) {
  const grupo = useContext(NoGrupo);
  const { como: Tag = "button" as ElementType, ...rest } = props as { como?: ElementType };
  const forma = "grid size-11 shrink-0 place-content-center rounded-full";
  if (grupo) return <Tag {...rest} className={`topo-item ${forma} ${className}`} />;
  return <Botao como={Tag} {...rest} className={`btn-glass ${forma} ${className}`} />;
}
