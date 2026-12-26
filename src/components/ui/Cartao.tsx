"use client";

import type { ComponentProps } from "react";
import { GlassFill, useSurfaceGlass } from "./GlassFill";

/** Cartão (`<section>`) que vira vidro parado com a chave da conta. Serve em tela do servidor. Não ponha um por linha de lista. */
export function Cartao({ children, className, ...props }: ComponentProps<"section">) {
  const glass = useSurfaceGlass();
  return (
    <section
      {...props}
      data-glass-host={glass ? "" : undefined}
      className={glass ? `cartao-vidro ${className ?? ""}` : className}
    >
      {glass ? <GlassFill kind="clear" parado /> : null}
      {children}
    </section>
  );
}
