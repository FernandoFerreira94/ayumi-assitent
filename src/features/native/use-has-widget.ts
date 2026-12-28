"use client";

import { useSyncExternalStore } from "react";
import { widgetPlugin } from "./widget";

const noop = () => () => {};

/** Este aparelho tem o widget "Próximo horário" (só o app Android da loja, em versão com o plugin). */
export function useHasWidget(): boolean {
  return useSyncExternalStore(noop, () => widgetPlugin() !== null, () => false);
}
