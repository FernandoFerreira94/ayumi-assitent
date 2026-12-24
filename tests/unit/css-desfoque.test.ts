import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Se `-webkit-backdrop-filter` vem depois de `backdrop-filter`, a otimização do CSS descarta a propriedade padrão e o
 * Chrome (e o Android) fica sem desfoque. O prefixo tem de vir antes.
 */
describe("desfoque no globals.css", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const regras = [...css.matchAll(/[{;]\s*(-webkit-)?backdrop-filter:\s*([^;}]+)/g)];

  it("escreve sempre o prefixo antes da propriedade padrão, com o mesmo valor", () => {
    expect(regras.length).toBeGreaterThan(0);
    const pares = regras.map((r) => `${r[1] ?? ""}${r[2]!.trim()}`);
    for (let i = 0; i < pares.length; i += 2) expect(pares[i]).toBe(`-webkit-${pares[i + 1]}`);
  });
});
