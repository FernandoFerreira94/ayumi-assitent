import { beforeEach, describe, expect, it, vi } from "vitest";

let temPlaca = true;
const pedidos: unknown[] = [];
HTMLCanvasElement.prototype.getContext = function (tipo: string, opts?: WebGLContextAttributes) {
  pedidos.push([tipo, opts]);
  if (opts?.failIfMajorPerformanceCaveat && !temPlaca) return null;
  return { tipo, getExtension: () => null };
} as never;

async function liga() {
  vi.resetModules();
  await import("@/features/glass/placa");
}
const pede = (tipo: string) => document.createElement("canvas").getContext(tipo);

describe("vidro sem placa de vídeo", () => {
  const original = HTMLCanvasElement.prototype.getContext;
  beforeEach(async () => {
    HTMLCanvasElement.prototype.getContext = original;
    pedidos.length = 0;
    await liga();
  });

  it("desenhando no processador, o motor não recebe WebGL e fica no fundo do CSS", () => {
    temPlaca = false;
    expect(pede("webgl2")).toBeNull();
    expect(pede("webgl")).toBeNull();
    expect(pede("2d")).not.toBeNull();
  });

  it("com placa, entrega o WebGL e testa uma vez só", () => {
    temPlaca = true;
    expect(pede("webgl2")).not.toBeNull();
    expect(pede("webgl2")).not.toBeNull();
    expect(pedidos).toHaveLength(3);
  });
});
