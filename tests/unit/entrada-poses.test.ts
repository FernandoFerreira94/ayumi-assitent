import { describe, expect, it } from "vitest";
import { lugarDoMascote, tetoDaFolha } from "@/components/entrada/poses";

describe("poses do mascote no palco", () => {
  it("cena: inteiro acima dos botões", () => {
    expect(lugarDoMascote({ pose: "cena", largura: 390, altura: 844, folha: 0, acoes: 300 })).toEqual({ x: 195, y: 518, s: 1 });
  });

  it("espia: atrás da folha, no meio", () => {
    expect(lugarDoMascote({ pose: "espia", largura: 390, altura: 844, folha: 400, acoes: 0 })).toEqual({ x: 195, y: 478, s: 0.86 });
  });

  it("senta: em cima da folha, à direita", () => {
    expect(lugarDoMascote({ pose: "senta", largura: 390, altura: 844, folha: 480, acoes: 0 })).toEqual({ x: 308, y: 371, s: 0.52 });
  });

  it("cena em tela baixa encolhe, sem passar do piso", () => {
    const { s } = lugarDoMascote({ pose: "cena", largura: 375, altura: 667, folha: 0, acoes: 300, titulo: 150 });
    expect(s).toBeGreaterThanOrEqual(0.42);
    expect(s).toBeLessThan(1);
  });

  it("nunca cobre o título: encolhe quando a folha sobe", () => {
    const { y, s } = lugarDoMascote({ pose: "espia", largura: 390, altura: 844, folha: 500, acoes: 0, titulo: 210 });
    expect(s).toBeLessThan(0.86);
    expect(y - 236 * s).toBeGreaterThanOrEqual(210);
  });

  it("teto da folha deixa espaço para o título e tem piso", () => {
    expect(tetoDaFolha(844)).toBe(634);
    expect(tetoDaFolha(500)).toBe(320);
  });
});
