import { describe, expect, it } from "vitest";
import { suggestedMascot, suggestedTab } from "@/features/salon/mascot-suggest";

describe("aba inicial do seletor de mascote", () => {
  it("com a Bolha, barbearia abre em Masculino e o resto em Animais", () => {
    expect(suggestedTab("bolha", ["barbeiro", "colorista"])).toBe("masculino");
    expect(suggestedTab("bolha", ["nail_designer"])).toBe("animais");
    expect(suggestedTab("bolha")).toBe("animais");
  });
  it("com outro mascote, abre na categoria dele", () => {
    expect(suggestedTab("cachos", ["barbeiro"])).toBe("feminino");
    expect(suggestedTab("dino")).toBe("animais");
    expect(suggestedTab("topete")).toBe("masculino");
  });
});

describe("mascote já escolhido na tela Seu assistente", () => {
  it("barbearia com a Bolha começa no Topete; o resto fica como está", () => {
    expect(suggestedMascot("bolha", ["barbeiro"])).toBe("topete");
    expect(suggestedMascot("bolha", ["nail_designer"])).toBe("bolha");
    expect(suggestedMascot("cachos", ["barbeiro"])).toBe("cachos");
  });
});
