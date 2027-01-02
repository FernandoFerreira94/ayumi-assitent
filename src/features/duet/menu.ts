"use client";

import { useSyncExternalStore } from "react";

let aberto = false;
const listeners = new Set<() => void>();
const muda = (v: boolean) => {
  if (aberto === v) return;
  aberto = v;
  listeners.forEach((l) => l());
};

export const abrirMenu = () => muda(true);
export const fecharMenu = () => muda(false);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const le = () => aberto;
const fechado = () => false;
export const useMenu = () => ({ aberto: useSyncExternalStore(subscribe, le, fechado) });

/** Soltou o dedo: o menu fica aberto? `dx` = quanto andou (direita positivo). Longe ou rápido o bastante decide. */
export function decide(dx: number, ms: number, estavaAberto: boolean): boolean {
  const andou = estavaAberto ? -dx : dx;
  const passou = andou > 90 || (andou > 30 && andou / Math.max(ms, 1) > 0.4);
  return passou ? !estavaAberto : estavaAberto;
}
