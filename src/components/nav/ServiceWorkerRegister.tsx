"use client";

import { useEffect } from "react";
import { isNativeShell } from "@/features/install/platform";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    // App da loja: sem service worker. No Android ele refaz o pedido da página sem o "BubblyApp/" do user agent, e o
    // servidor achava que era o Chrome. A casca já tem a própria tela sem internet e o aviso nativo.
    if (isNativeShell(navigator.userAgent)) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
      return;
    }
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* sem service worker o app continua funcionando, só não abre offline */
    });
  }, []);
  return null;
}
