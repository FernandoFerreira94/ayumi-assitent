"use client";

import { useNativeShell } from "./useNativeShell";

/** Some dentro do app da loja: o que levaria a pessoa para o site ou para a loja. `inApp` é o palpite do servidor. */
export function BrowserOnly({ inApp, children }: { inApp: boolean; children: React.ReactNode }) {
  return useNativeShell(inApp) ? null : <>{children}</>;
}
