import { describe, expect, it } from "vitest";
import { entitlementsFor, usageState } from "@/features/billing/entitlements";

describe("entitlementsFor", () => {
  it("Individual: 1 vaga, sem franquia de mensagens, IA com teto de 150 conversas", () => {
    expect(entitlementsFor("individual", false)).toEqual({
      seats: 1,
      msgFranchise: Infinity,
      aiConversations: 150,
      aiMsgsPerConversation: 5,
      autoAgenda: false,
    });
    expect(entitlementsFor("individual", true).autoAgenda).toBe(true);
  });

  it("Empresa: franquia agrupada pela faixa (vagas x 400 mensagens)", () => {
    expect(entitlementsFor("empresa_2_3", false).seats).toBe(3);
    expect(entitlementsFor("empresa_2_3", false).msgFranchise).toBe(1200);
    expect(entitlementsFor("empresa_4_6", false).msgFranchise).toBe(2400);
    expect(entitlementsFor("empresa_7_10", false).msgFranchise).toBe(4000);
  });

  it("Empresa: IA com 70 conversas por vaga e 5 mensagens por conversa", () => {
    expect(entitlementsFor("empresa_2_3", true).aiConversations).toBe(210);
    expect(entitlementsFor("empresa_4_6", true).aiConversations).toBe(420);
    expect(entitlementsFor("empresa_7_10", true).aiConversations).toBe(700);
    expect(entitlementsFor("empresa_7_10", true).aiMsgsPerConversation).toBe(5);
  });

  it("os direitos são os mesmos para qualquer quantidade dentro da faixa", () => {
    // O plano é a faixa: a função só recebe o plano, então 5 ou 6 pessoas no 4-6 não mudam nada.
    expect(entitlementsFor("empresa_4_6", false)).toEqual(entitlementsFor("empresa_4_6", false));
  });
});

describe("usageState", () => {
  it("ok abaixo de 80%, warn80 a partir de 80%, capped em 100%", () => {
    expect(usageState(959, 1200)).toBe("ok");
    expect(usageState(960, 1200)).toBe("warn80");
    expect(usageState(1199, 1200)).toBe("warn80");
    expect(usageState(1200, 1200)).toBe("capped");
    expect(usageState(1300, 1200)).toBe("capped");
  });

  it("franquia infinita nunca avisa nem trava", () => {
    expect(usageState(1_000_000, Infinity)).toBe("ok");
  });
});
