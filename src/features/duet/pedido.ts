"use client";

import { useSyncExternalStore } from "react";

/** O que a pessoa escreveu no campo da barra, esperando a tela da conversa. `n` conta os envios: o mesmo texto vale de novo. */
export type Pedido = { texto: string; n: number };

let pedido: Pedido | null = null;
const listeners = new Set<() => void>();

export function pedir(texto: string) {
  pedido = { texto, n: (pedido?.n ?? 0) + 1 };
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const lerPedido = () => pedido;
export const usePedido = () => useSyncExternalStore(subscribe, lerPedido, () => null);
