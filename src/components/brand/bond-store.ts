"use client";

import { useSyncExternalStore } from "react";
import type { Bond } from "@/features/salon/mascot-bond";
import { bondLevel } from "./voice";

// Intimidade no aparelho: o layout entrega, o Painel, o agendar e o perfil leem.
const INITIAL: Bond = { days: 0, formal: false };
let bond = INITIAL;
const listeners = new Set<() => void>();

export function setBond(next: Bond): void {
  bond = next;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function useBond() {
  const b = useSyncExternalStore(
    subscribe,
    () => bond,
    () => INITIAL,
  );
  return { ...b, level: bondLevel(b.days, b.formal) };
}
