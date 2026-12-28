"use client";

import { useSyncExternalStore } from "react";
import { formatTime } from "@/lib/dates";

// Confere a cada minuto e na volta para o app: o aparelho pode ter passado horas em segundo plano
function subscribe(avisa: () => void) {
  const timer = setInterval(avisa, 60_000);
  document.addEventListener("visibilitychange", avisa);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", avisa);
  };
}

const horaAgora = () => Number(formatTime(new Date()).slice(0, 2));

/** Hora do estúdio (0 a 23); null no servidor. */
export const useHora = () => useSyncExternalStore(subscribe, horaAgora, () => null);
