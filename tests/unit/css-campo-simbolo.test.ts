import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * O R$, o @ e a lupa são desenhados antes do campo, soltos por cima dele. Desfoque no campo cria uma camada própria,
 * que passa a cobrir esses símbolos.
 */
describe("símbolo dentro do campo", () => {
  it("nenhum campo tem desfoque, para não cobrir o símbolo que vem antes dele", () => {
    const css = readFileSync("src/app/globals.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const regras = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, seletor, corpo]) => ({ seletor: seletor!.trim(), corpo: corpo! }));
    const campos = regras.filter((r) => /(^|[\s,>+~])(input|select|textarea)\b[^,]*(,|$)/.test(r.seletor));
    expect(campos.length).toBeGreaterThan(0);
    const comDesfoque = campos.filter((r) => /backdrop-filter:(?!\s*none)/.test(r.corpo)).map((r) => r.seletor);
    expect(comDesfoque).toEqual([]);
  });
});
