"use client";

import { useSyncExternalStore } from "react";
import { isIosStoreApp, isNativeShell } from "./platform";

const noSubscription = () => () => {};

/** false no servidor e na primeira pintura: ali ainda não se sabe o aparelho (o palpite do servidor pode errar). */
export function useSettled(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}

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

/** true no app da loja em iPhone ou iPad (sem preço nem assinatura). `server` é o palpite do servidor pelo cabeçalho. */
export function useIosStoreApp(server = false): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => isIosStoreApp(navigator.userAgent),
    () => server,
  );
}
