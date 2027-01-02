"use client";

import { useSyncExternalStore } from "react";
import type { MenuData } from "@/components/nav/menu-data";
import type { Aviso } from "@/features/notifications/core";

/**
 * O topo e a barra moram no layout, que não é refeito ao trocar de tela. Cada página entrega aqui o que já buscou
 * (avisos do sino e dados do menu), e a casca mostra sempre o mais novo.
 */
type Dados = { avisos: Aviso[]; menu: MenuData | null };
let dados: Dados = { avisos: [], menu: null };
const quando = { avisos: 0, menu: 0 };
const listeners = new Set<() => void>();

/** `em` = hora do servidor. Página guardada que volta à tela traz dado velho: não passa por cima do novo. */
export function publicar<K extends keyof Dados>(chave: K, valor: Dados[K], em: number) {
  if (em <= quando[chave]) return;
  quando[chave] = em;
  dados = { ...dados, [chave]: valor };
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const VAZIO = dados;
export const useCasca = () => useSyncExternalStore(subscribe, () => dados, () => VAZIO);
