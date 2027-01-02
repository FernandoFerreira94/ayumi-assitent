"use client";

import { useSyncExternalStore } from "react";
import { useIsWide } from "@/lib/use-media";

let on = false;
const listeners = new Set<() => void>();

export function setDuet(value: boolean) {
  if (on === value) return;
  on = value;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** A conta tem a chave. No servidor é sempre false. */
export const useDuetConta = () => useSyncExternalStore(subscribe, () => on, () => false);

/** A casca está na tela: conta com a chave, no celular. Tablet e desktop seguem com o menu lateral. */
export function useDuet(): boolean {
  const conta = useDuetConta();
  const largo = useIsWide();
  return conta && !largo;
}

/** O mesmo, fora do React (ouvintes do documento). */
export const duetAgora = () => on && !(window.matchMedia?.("(min-width: 48rem)").matches ?? false);
