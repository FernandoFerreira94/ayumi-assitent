"use client";

import { useSyncExternalStore } from "react";

let on = false;
const listeners = new Set<() => void>();

export function setGlass(value: boolean) {
  if (on === value) return;
  on = value;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** true quando a conta logada usa o vidro. No servidor é sempre false. */
export const useGlass = () => useSyncExternalStore(subscribe, () => on, () => false);
