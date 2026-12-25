import type { BrowserContext } from "@playwright/test";

/**
 * Aparelho sem WebGL2: o vidro monta igual, mas fica no fundo do CSS. Use nos fluxos em que o desenho não é o assunto:
 * sem placa de vídeo cada quadro do motor custa segundos no CI e atrasa também o teste que roda ao lado.
 */
export const semWebGL2 = (context: BrowserContext) =>
  context.addInitScript(() => {
    for (const tela of [HTMLCanvasElement, window.OffscreenCanvas]) {
      if (!tela) continue;
      const orig = tela.prototype.getContext as (...a: unknown[]) => unknown;
      tela.prototype.getContext = function (this: unknown, tipo: string, ...rest: unknown[]) {
        return tipo === "webgl2" ? null : orig.call(this, tipo, ...rest);
      } as never;
    }
  });
