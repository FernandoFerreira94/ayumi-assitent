"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { MascotMood, MascotWeather } from "@/components/brand/Mascot";
import type { Objeto } from "@/components/brand/Receitas";

/** O que o mascote do topo mostra: a cara, o que segura e o que diz no balão. */
export type Fala = {
  mood: MascotMood;
  objeto?: Objeto;
  weather?: MascotWeather;
  texto?: string;
  /** Segunda linha, menor. */
  detalhe?: string;
  /** Quanto fica (padrão 2800). 0 = até a próxima fala. */
  ms?: number;
  acao?: { rotulo: string; fazer: () => void };
};

type Estado = { fala: Fala; pensando: boolean; vez: number };

const PADRAO_MS = 2800;
let calma: Fala = { mood: "neutral" };
let estado: Estado = { fala: calma, pensando: false, vez: 0 };
let relogio: ReturnType<typeof setTimeout> | undefined;
let toque: (() => void) | null = null;
const listeners = new Set<() => void>();

function muda(p: Partial<Estado>) {
  estado = { ...estado, ...p };
  listeners.forEach((l) => l());
}

/** Troca a cara e o balão; depois volta ao repouso da tela. */
export function falar(f: Fala) {
  clearTimeout(relogio);
  muda({ fala: f, vez: estado.vez + 1 });
  const ms = f.ms ?? PADRAO_MS;
  if (ms) relogio = setTimeout(calar, ms);
}

/** Fecha o balão e volta à cara da tela. */
export function calar() {
  clearTimeout(relogio);
  muda({ fala: calma });
}

/** Aro girando em volta do mascote e três pontinhos no balão. */
export const pensar = (on: boolean) => muda({ pensando: on });

/** A cara de quando não há nada a dizer. Não interrompe uma fala que está na tela. */
export function repouso(f: Omit<Fala, "texto" | "acao" | "ms">) {
  const calado = estado.fala === calma;
  calma = f;
  if (calado) muda({ fala: calma });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const INICIO: Estado = estado;

export const useMascote = () => useSyncExternalStore(subscribe, () => estado, () => INICIO);

/** A tela atual diz o que o toque no mascote faz; sem isso ele leva à conversa. */
export function useToqueNoMascote(fazer: (() => void) | null) {
  useEffect(() => {
    if (!fazer) return;
    toque = fazer;
    return () => {
      if (toque === fazer) toque = null;
    };
  }, [fazer]);
}
/** true = a tela tratou o toque. */
export function tocarMascote(): boolean {
  toque?.();
  return toque !== null;
}
