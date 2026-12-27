/**
 * Sem placa de vídeo (ou com ela desligada no navegador) o WebGL é desenhado no processador e a tela trava por segundos.
 * Nesse caso o pedido de WebGL volta vazio: o motor do vidro já sabe ficar no fundo do CSS. Feito aqui para não editar o kit.
 */
const testado = new Map<string, boolean>();

if (typeof HTMLCanvasElement !== "undefined") {
  const original = HTMLCanvasElement.prototype.getContext as (...a: unknown[]) => unknown;
  const temPlaca = (tipo: string) => {
    let tem = testado.get(tipo);
    if (tem === undefined) {
      const teste = original.call(document.createElement("canvas"), tipo, { failIfMajorPerformanceCaveat: true }) as WebGLRenderingContext | null;
      tem = !!teste;
      // O navegador limita quantos contextos existem ao mesmo tempo: o de teste é devolvido na hora
      teste?.getExtension("WEBGL_lose_context")?.loseContext();
      testado.set(tipo, tem);
    }
    return tem;
  };
  for (const tela of [HTMLCanvasElement, globalThis.OffscreenCanvas]) {
    if (!tela) continue;
    const orig = tela.prototype.getContext as (...a: unknown[]) => unknown;
    tela.prototype.getContext = function (this: unknown, tipo: string, ...rest: unknown[]) {
      if ((tipo === "webgl2" || tipo === "webgl") && !temPlaca(tipo)) return null;
      return orig.call(this, tipo, ...rest);
    } as never;
  }
}

export {};
