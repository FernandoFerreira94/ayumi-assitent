"use client";

import { useEffect } from "react";
import { setGlass, setGlassPreview } from "./useGlass";

/** Leva a decisão do servidor (glassEnabled e glassPreview) para o store do cliente. */
export function GlassSync({ on, preview = false }: { on: boolean; preview?: boolean }) {
  useEffect(() => {
    setGlass(on);
    setGlassPreview(preview);
    // Para o que muda só em CSS (pílulas de escolha)
    document.documentElement.toggleAttribute("data-tema-vidro", on);
    document.documentElement.toggleAttribute("data-vidro-previa", preview);
    return () => {
      setGlass(false);
      setGlassPreview(false);
      document.documentElement.removeAttribute("data-tema-vidro");
      document.documentElement.removeAttribute("data-vidro-previa");
    };
  }, [on, preview]);
  return null;
}
