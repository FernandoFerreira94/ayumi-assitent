"use client";

import { useEffect } from "react";
import { DUET_COOKIE } from "./aparelho";
import { vigiarToques } from "./nascer";
import { setDuet } from "./useDuet";

/** Leva a decisão do servidor (duetEnabled) para o aparelho: store, atributo do <html> e cookie da primeira pintura. */
export function DuetSync({ on }: { on: boolean }) {
  useEffect(() => {
    setDuet(on);
    document.documentElement.toggleAttribute("data-duet", on);
    document.cookie = `${DUET_COOKIE}=${on ? 1 : ""}; path=/; max-age=${on ? 31536000 : 0}; samesite=lax`;
    const parar = on ? vigiarToques() : null;
    return () => {
      parar?.();
      setDuet(false);
      document.documentElement.removeAttribute("data-duet");
    };
  }, [on]);
  return null;
}
