import { describe, expect, it } from "vitest";
import { clearDraft, setDraft, takeDraft } from "@/features/fichas/ui/draft";

describe("rascunho de ficha por agendamento", () => {
  it("devolve o rascunho uma vez e limpa", () => {
    const data = { technique: "russo" };
    setDraft("a", "lash", data);
    expect(takeDraft("a")).toEqual({ kind: "lash", data });
    expect(takeDraft("a")).toBeNull();
  });

  it("sem rascunho devolve null", () => {
    expect(takeDraft("b")).toBeNull();
  });

  it("clearDraft apaga", () => {
    setDraft("c", "color", { base: "6" });
    clearDraft("c");
    expect(takeDraft("c")).toBeNull();
  });

  it("guarda um rascunho por agendamento; o novo substitui o anterior", () => {
    setDraft("d", "lash", { v: 1 });
    setDraft("e", "color", { v: 2 });
    setDraft("d", "lash", { v: 3 });
    expect(takeDraft("d")).toEqual({ kind: "lash", data: { v: 3 } });
    expect(takeDraft("e")).toEqual({ kind: "color", data: { v: 2 } });
  });
});
