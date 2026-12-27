"use client";

import { useSyncExternalStore } from "react";
import "./placa";

function chave() {
  let on = false;
  const listeners = new Set<() => void>();
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  };
  return {
    set(value: boolean) {
      if (on === value) return;
      on = value;
      listeners.forEach((l) => l());
    },
    use: () => useSyncExternalStore(subscribe, () => on, () => false),
  };
}

const vidro = chave();
const previa = chave();

export const setGlass = vidro.set;
export const setGlassPreview = previa.set;

/** true quando a tela usa o vidro. No servidor é sempre false. */
export const useGlass = vidro.use;
/** true só na conta WebCode: visual novo que ainda não foi aprovado. No CSS é `html[data-vidro-previa]`. */
export const useGlassPreview = previa.use;
