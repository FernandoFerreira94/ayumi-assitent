"use client";

import type { ReactNode } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { GlassFill } from "./GlassFill";

/**
 * Um `<input>` de sempre dentro de um corpo de vidro (com o que mais estiver no campo, como o olho da senha). A moldura
 * existe com ou sem a chave: o vidro liga depois da página pronta, e trocar o campo de lugar perderia o que já foi
 * digitado, o foco e o preenchimento automático.
 */
export function CampoVidro({ children, className = "" }: { children: ReactNode; className?: string }) {
  const glass = useGlass();
  return (
    <div data-glass-host={glass ? "" : undefined} className={`${glass ? "campo-vidro relative" : ""} ${className}`.trim() || undefined}>
      {glass ? <GlassFill kind="clear" parado /> : null}
      {children}
    </div>
  );
}
