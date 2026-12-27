"use client";

import { useEffect } from "react";
import { GLASS_COOKIE } from "./aparelho";
import { setGlass, setGlassPreview } from "./useGlass";

/** Leva a decisão do servidor (glassEnabled e glassPreview) para o store do cliente, e lembra no aparelho para a tela de entrar. */
export function GlassSync({ on, preview = false }: { on: boolean; preview?: boolean }) {
  useEffect(() => {
    setGlass(on);
    setGlassPreview(preview);
    // Para o que muda só em CSS (pílulas de escolha)
    document.documentElement.toggleAttribute("data-tema-vidro", on);
    document.documentElement.toggleAttribute("data-vidro-previa", preview);
    document.cookie = `${GLASS_COOKIE}=${on ? 1 : ""}; path=/; max-age=${on ? 31536000 : 0}; samesite=lax`;
    return () => {
      setGlass(false);
      setGlassPreview(false);
      document.documentElement.removeAttribute("data-tema-vidro");
      document.documentElement.removeAttribute("data-vidro-previa");
    };
  }, [on, preview]);
  return null;
}
