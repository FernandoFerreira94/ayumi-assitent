"use client";

import { useSyncExternalStore } from "react";
import { isNativeShell } from "./platform";

const noSubscription = () => () => {};

/**
 * true dentro do app da loja. `server` é o palpite do servidor pelo cabeçalho; no Android ele pode errar, porque uma
 * página que passa pelo service worker chega ao servidor sem o "BubblyApp/". No aparelho vale o navigator.
 */
export function useNativeShell(server = false): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => isNativeShell(navigator.userAgent),
    () => server,
  );
}
