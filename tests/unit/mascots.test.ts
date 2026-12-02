import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_MASCOT, isMascotKind, MASCOT_GROUPS, MASCOTS } from "@/components/brand/mascots";

const css = readFileSync("src/components/brand/mascot-themes.css", "utf8");
const season = readFileSync("src/components/brand/SeasonAccessory.tsx", "utf8");

describe("mascotes e temas de cor", () => {
  it("ids únicos e só letras minúsculas (o script do <head> confia nisso)", () => {
    const ids = MASCOTS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z]+$/);
  });
  it("cada mascote tem o bloco de cores no CSS", () => {
    for (const m of MASCOTS) expect(css).toContain(`[data-mascot="${m.id}"]`);
  });
  it("valida o que vem do banco", () => {
    expect(isMascotKind("mia")).toBe(true);
    expect(isMascotKind("dragao")).toBe(false);
    expect(isMascotKind(DEFAULT_MASCOT)).toBe(true);
  });
  it("seletor por categoria: só a Bolha fica fora das categorias e nenhuma categoria vem vazia", () => {
    expect(MASCOTS.filter((m) => m.group === "padrao").map((m) => m.id)).toEqual([DEFAULT_MASCOT]);
    for (const g of MASCOT_GROUPS) expect(MASCOTS.some((m) => m.group === g.id)).toBe(true);
  });
  it("cada mascote aparece na abertura", () => {
    for (const m of MASCOTS.filter((x) => x.id !== DEFAULT_MASCOT))
      expect(css).toContain(`[data-mascot="${m.id}"] .splash-kind[data-k="${m.id}"]`);
  });
  it("traje de data tem cor fixa, nunca a cor do mascote", () => {
    expect(season).not.toContain("var(--m-");
  });
});
