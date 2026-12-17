import { describe, expect, it } from "vitest";
import { PAGE_TOURS, isPageTourId } from "@/features/tour/pages";

describe("PAGE_TOURS", () => {
  const ids = Object.keys(PAGE_TOURS);

  it("cobre as quatro páginas", () => {
    expect([...ids].sort()).toEqual(["clientes", "financeiro", "pagamentos-equipe", "recursos"]);
  });

  it.each(ids)("%s: exatamente 2 passos, com botão, alvo e textos curtos", (id) => {
    const steps = PAGE_TOURS[id as keyof typeof PAGE_TOURS];
    expect(steps).toHaveLength(2);
    for (const s of steps) {
      expect(s.advance).toBe("next");
      expect(s.target).toMatch(/^\[data-tour="[a-z-]+"\]$/);
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.text.length).toBeGreaterThan(0);
      expect(s.text.length).toBeLessThanOrEqual(60);
    }
  });

  it("isPageTourId só aceita ids conhecidos", () => {
    expect(isPageTourId("clientes")).toBe(true);
    expect(isPageTourId("nada")).toBe(false);
    expect(isPageTourId("toString")).toBe(false);
  });
});
