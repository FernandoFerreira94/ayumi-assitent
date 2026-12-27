"use client";

import { useEffect } from "react";
import { isNativeShell } from "@/features/install/platform";
import { safeAppPath } from "@/features/push/native-core";
import { backAction, OPEN_LAYER } from "./back";
import { APP_LINK_PREFIX, appPathFromLink, needsNavigation } from "./links";
import { siteUrlToOverlay } from "./site-links";

/**
 * Só roda dentro do app da loja (casca Capacitor). Escuta os links br.app.bubbly://... que abrem o app.
 * Volta do login e da ligação do Google Agenda, botão voltar do Android e toque numa notificação nativa.
 * Link do site (privacidade, termos) abre por cima do app, em vez de jogar a pessoa no navegador.
 */
export function NativeBridge() {
  useEffect(() => {
    if (!isNativeShell(navigator.userAgent)) return;
    const handles: { remove: () => Promise<void> }[] = [];
    let cancelled = false;
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      const url = link && siteUrlToOverlay(link.href);
      if (!url) return;
      e.preventDefault();
      void import("@capacitor/browser")
        .then(({ Browser }) => Browser.open({ url }))
        .catch(() => location.assign(url));
    };
    document.addEventListener("click", onClick);
    void (async () => {
      const { Capacitor } = await import("@capacitor/core");
      const { App } = await import("@capacitor/app");
      handles.push(
        await App.addListener("appUrlOpen", async ({ url }) => {
          // Toque no widget ou comando da Siri: vai para a tela; needsNavigation decide se precisa
          const path = appPathFromLink(url);
          if (path) {
            if (needsNavigation(path, location)) location.assign(path);
            return;
          }
          if (url.startsWith(`${APP_LINK_PREFIX}google`)) {
            const { finishNativeGoogleLink } = await import("./google-login");
            location.replace(await finishNativeGoogleLink(url));
            return;
          }
          if (!url.startsWith(`${APP_LINK_PREFIX}auth`)) return;
          const { finishNativeGoogleLogin } = await import("./google-login");
          const result = await finishNativeGoogleLogin(url);
          // Navegação completa: o servidor lê o cookie novo e o /entrar leva para a agenda (ou o /admin, se for o dono)
          location.replace(result.ok ? "/entrar" : `/login?error=${encodeURIComponent(result.error)}`);
        }),
      );
      // Android: sem isto, o voltar com uma folha aberta trocava de página por baixo dela
      handles.push(
        await App.addListener("backButton", ({ canGoBack }) => {
          const action = backAction(!!document.querySelector(OPEN_LAYER), canGoBack);
          if (action === "close") {
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
          } else if (action === "back") history.back();
          else void App.minimizeApp();
        }),
      );
      if (Capacitor.isPluginAvailable("PushNotifications")) {
        const { PushNotifications } = await import("@capacitor/push-notifications");
        handles.push(
          await PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
            const data = notification.data as { url?: unknown } | undefined;
            location.assign(safeAppPath(data?.url));
          }),
        );
      }
      if (cancelled) handles.forEach((h) => void h.remove());
    })();
    return () => {
      cancelled = true;
      document.removeEventListener("click", onClick);
      handles.forEach((h) => void h.remove());
    };
  }, []);
  return null;
}
