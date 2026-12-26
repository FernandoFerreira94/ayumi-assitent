"use client";

import { useEffect } from "react";
import { GLASS_COOKIE } from "./aparelho";
import { setGlass } from "./useGlass";

/** Leva a decisão do servidor (glassEnabled) para o store do cliente, e lembra no aparelho para a tela de entrar. */
export function GlassSync({ on }: { on: boolean }) {
  useEffect(() => {
    setGlass(on);
    // Para o que muda só em CSS (pílulas de escolha)
    document.documentElement.toggleAttribute("data-tema-vidro", on);
    document.cookie = `${GLASS_COOKIE}=${on ? 1 : ""}; path=/; max-age=${on ? 31536000 : 0}; samesite=lax`;
    return () => {
      setGlass(false);
      document.documentElement.removeAttribute("data-tema-vidro");
    };
  }, [on]);
  return null;
}
