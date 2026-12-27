import type { BrowserContext } from "@playwright/test";

/**
 * Teclado do iPhone no Chromium: como no iOS, a tela não encolhe, só a área visível (visualViewport).
 * Na página, `window.__teclado(px)` abre o teclado com essa altura (0 fecha) e o KeyboardWatcher reage.
 */
export const tecladoFalso = (context: BrowserContext) =>
  context.addInitScript(() => {
    const vv = new EventTarget();
    let kb = 0;
    Object.defineProperties(vv, {
      height: { get: () => window.innerHeight - kb },
      width: { get: () => window.innerWidth },
      offsetTop: { get: () => 0 },
      offsetLeft: { get: () => 0 },
      scale: { get: () => 1 },
    });
    Object.defineProperty(window, "visualViewport", { get: () => vv });
    (window as unknown as { __teclado: (px: number) => void }).__teclado = (px) => {
      kb = px;
      vv.dispatchEvent(new Event("resize"));
    };
  });
