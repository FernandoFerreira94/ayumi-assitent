"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

const ESPERA_MS = 500;

/** Devolve uma função: true quando já passaram 500 ms desde que `pronto` ficou verdadeiro. */
export function useArmado(pronto: boolean): () => boolean {
  const desde = useRef<number | null>(null);
  // Layout effect: o relógio começa antes de a tela pintar o botão disponível
  useLayoutEffect(() => {
    desde.current = pronto ? performance.now() : null;
  }, [pronto]);
  return useCallback(() => desde.current !== null && performance.now() - desde.current >= ESPERA_MS, []);
}
