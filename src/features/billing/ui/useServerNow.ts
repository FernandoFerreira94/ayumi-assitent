"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const CLOCK_MS = 30_000;

/**
 * A hora do servidor, que corre pelo relógio do aparelho: um aparelho atrasado não promete o que já venceu.
 * Relida de tempos em tempos e quando a aba volta, porque o teste pode acabar com a tela aberta.
 */
export function useServerNow(serverNow: string) {
  const offset = useRef(0);
  const [clock, setClock] = useState(() => ({ from: serverNow, at: new Date(serverNow) }));
  const read = useCallback(() => new Date(Date.now() + offset.current), []);
  const refresh = useCallback((at: Date) => setClock({ from: serverNow, at }), [serverNow]);

  useEffect(() => {
    offset.current = Date.parse(serverNow) - Date.now();
    const tick = () => refresh(read());
    const timer = window.setInterval(tick, CLOCK_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [serverNow, read, refresh]);

  // Página recarregada pelo servidor: a hora nova vale já, sem esperar o relógio
  const now = clock.from === serverNow ? clock.at : new Date(serverNow);
  return { now, read, refresh };
}
