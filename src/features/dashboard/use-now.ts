"use client";

import { useSyncExternalStore } from "react";

const TICK = 30_000;
const subscribeClock = (cb: () => void) => {
  const t = setInterval(cb, TICK);
  return () => clearInterval(t);
};

/** Relógio de meio em meio minuto, para o "em 20 min" andar sozinho (null no servidor). */
export function useNow(): Date | null {
  const tick = useSyncExternalStore(
    subscribeClock,
    () => Math.floor(Date.now() / TICK),
    () => null,
  );
  return tick === null ? null : new Date(tick * TICK);
}

/** Iniciais de um nome ("Ana Costa" → "AC"). */
export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
