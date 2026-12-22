import { describe, expect, it } from "vitest";
import { normalizeQuery, normalizeText } from "@/features/suporte-ia/articles";

describe("normalizeQuery", () => {
  it("minúsculas, sem acento, sem palavras vazias e com sinônimos", () => {
    const q = normalizeQuery("Como faço pra MARCAR horário?");
    expect(q).toContain("marcar");
    expect(q).toContain("agendar");
    expect(q).toContain("horario");
    expect(q).not.toContain("como");
    expect(q).not.toContain("pra");
  });
  it("string vazia ou só palavras vazias → []", () => {
    expect(normalizeQuery("")).toEqual([]);
    expect(normalizeQuery("como é que eu faço?")).toEqual([]);
  });
  it("só sobra letra e número (seguro para o tsquery)", () => {
    for (const t of normalizeQuery("whats'app | conectar & (x) !!")) expect(t).toMatch(/^[a-z0-9]+$/);
  });
  it("normalizeText tira acento e pontuação", () => {
    expect(normalizeText("Quanto CUSTA, o plano?")).toBe("quanto custa o plano");
  });
});
