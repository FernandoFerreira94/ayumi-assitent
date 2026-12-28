"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

const ESPERA_MS = 500;

/**
 * Devolve uma função: true quando já passaram 500 ms desde que `pronto` ficou verdadeiro.
 * `versao`: quando muda, a espera recomeça (o que se confirma mudou debaixo do dedo).
 */
export function useArmado(pronto: boolean, versao?: string): () => boolean {
  const desde = useRef<number | null>(null);
  // Layout effect: o relógio começa antes de a tela pintar o botão disponível
  useLayoutEffect(() => {
    desde.current = pronto ? performance.now() : null;
  }, [pronto, versao]);
  return useCallback(() => desde.current !== null && performance.now() - desde.current >= ESPERA_MS, []);
}
