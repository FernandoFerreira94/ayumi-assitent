"use client";

import { useCallback, useRef, type RefObject } from "react";

/**
 * O sino é um <dialog> modal: ficaria por cima de qualquer folha. `pausar` o esconde enquanto uma folha está
 * aberta e `voltar` o reabre como estava; `pausado` diz ao `onClose` que não é a pessoa fechando.
 */
export function useSinoPausa(ref: RefObject<HTMLDialogElement | null>) {
  const pausado = useRef(false);
  const pausar = useCallback(() => {
    if (!ref.current?.open) return;
    pausado.current = true;
    ref.current.close();
  }, [ref]);
  const voltar = useCallback(() => {
    if (!pausado.current) return;
    ref.current?.showModal();
    // Só depois de reabrir: o evento `close` do `pausar` chega numa volta seguinte e ainda precisa ver a pausa
    setTimeout(() => (pausado.current = false), 0);
  }, [ref]);
  return { pausar, voltar, pausado };
}
