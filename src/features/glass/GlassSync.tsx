"use client";

import { useEffect } from "react";
import { setGlass } from "./useGlass";

/** Leva a decisão do servidor (glassEnabled) para o store do cliente. */
export function GlassSync({ on }: { on: boolean }) {
  useEffect(() => {
    setGlass(on);
    return () => setGlass(false);
  }, [on]);
  return null;
}
