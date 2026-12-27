import { expect, type BrowserContext, type Page } from "@playwright/test";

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

/**
 * O CI não tem placa de vídeo, e aí o app deixa o vidro no fundo do CSS (`features/glass/placa`). Nos specs que precisam
 * do motor, faz o navegador de teste passar por um com placa.
 */
export const comPlaca = (context: BrowserContext) =>
  context.addInitScript(() => {
    for (const tela of [HTMLCanvasElement, window.OffscreenCanvas]) {
      if (!tela) continue;
      const orig = tela.prototype.getContext as (...a: unknown[]) => unknown;
      tela.prototype.getContext = function (this: unknown, tipo: string, opts?: Record<string, unknown>) {
        return orig.call(this, tipo, opts && { ...opts, failIfMajorPerformanceCaveat: false });
      } as never;
    }
  });

/**
 * O motor inteiro ligado, menos o desenho: monta, mede, anima e responde ao toque, mas as chamadas que pintam não fazem
 * nada. Sem placa de vídeo (CI) pintar é 95% do tempo e estoura o limite dos testes. O desenho de verdade fica em
 * `vidro.spec` (abas e barra), `vidro-gaveta` (gaveta), `vidro-painel` (cartões) e `vidro-link` (agendar do começo ao fim).
 */
export const motorSemDesenho = async (context: BrowserContext) => {
  await comPlaca(context);
  await context.addInitScript(() => {
    const nada = () => {};
    Object.assign(window.WebGL2RenderingContext.prototype, {
      drawArrays: nada,
      drawElements: nada,
      drawArraysInstanced: nada,
      drawElementsInstanced: nada,
      generateMipmap: nada,
      blitFramebuffer: nada,
    });
  });
};

/** O vidro liga logo depois de a tela responder ao toque; antes disso um clique se perde ou cai no lugar errado. */
export const vidroLigado = (page: Page) => expect(page.locator(".grupo-topo")).toBeVisible({ timeout: 15_000 });
