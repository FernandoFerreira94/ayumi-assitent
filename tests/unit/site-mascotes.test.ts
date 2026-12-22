// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const temas = JSON.parse(readFileSync("site/src/temas.json", "utf8"));
const svgs = JSON.parse(readFileSync("site/src/mascotes.json", "utf8"));
const IDS = ["bolha", "franja", "cachos", "gatinho", "rabo", "topete", "polvo", "lenco", "barba"];

describe("mascotes do site", () => {
  it.each(IDS)("%s tem desenho e todas as cores", (id) => {
    const t = temas[id];
    expect(svgs[id]).toMatch(/^<svg/);
    expect(svgs[id]).toContain("_R_0_");
    expect([t.r.length, t.b.length]).toEqual([5, 2]);
    for (const c of [...t.r, ...t.b, t.eye, t.ck, t.x, t.p, t.s, t.a]) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("as cores são as do app hoje", () => {
    const css = readFileSync("src/components/brand/mascot-themes.css", "utf8");
    const bloco = css.match(/\[data-mascot="topete"\]\s*\{([^}]*)\}/)![1];
    expect(bloco).toContain(`--m-rim-0: ${temas.topete.r[0]}`);
  });
});
