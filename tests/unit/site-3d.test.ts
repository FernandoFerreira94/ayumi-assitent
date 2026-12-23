// @vitest-environment node
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildBundle } from "../../scripts/site-3d.mjs";

describe("motor 3D do site", () => {
  it("m3.js está igual ao gerado pela fonte", async () => {
    expect(readFileSync("site/public/js/m3.js", "utf8")).toBe(await buildBundle());
  }, 60_000);

  it("comprimido, fica abaixo de 230 KB", () => {
    expect(gzipSync(readFileSync("site/public/js/m3.js")).length).toBeLessThan(230 * 1024);
  });

  it("a cadeira não dá volta completa e o mascote do dia não pula sozinho", () => {
    const s = readFileSync("site/src/3d/scenes3d.js", "utf8");
    const barbearia = s.slice(s.indexOf("\nbarbearia(S){"), s.indexOf("\nequipes(S){"));
    const roll = s.slice(s.indexOf("\nroll(k)"), s.indexOf("\nunhas(S){"));
    expect(barbearia.length).toBeGreaterThan(100);
    expect(roll.length).toBeGreaterThan(50);
    expect(barbearia).not.toContain("base+=Math.PI*2");
    // o pulo de um cartão para o outro é da página (js/paginas.js); a cena só amassa ao pousar
    expect(roll).not.toContain("hop(");
    expect(roll).toContain("S.pousou");
    expect(roll).not.toContain("rotation");
  });

  it("perde e recupera o contexto gráfico sem travar o desenho", () => {
    const m = readFileSync("site/src/3d/m3d.js", "utf8");
    expect(m).toContain("webglcontextlost");
    expect(m).toContain("webglcontextrestored");
  });
});
