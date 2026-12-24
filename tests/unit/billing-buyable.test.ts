// @vitest-environment node
import { describe, expect, it } from "vitest";
import { canBuy, leavesEmpresaWarning, suggestedPlan } from "@/features/billing/buyable";
import { getPlan } from "@/features/billing/plans";
import { parseSiteChoice } from "@/features/billing/site-choice";

describe("que planos cada conta pode pagar", () => {
  it("faixa Empresa só para quem já está no Empresa; Individual para os dois", () => {
    expect(canBuy(getPlan("empresa_2_3")!, "individual")).toBe(false);
    expect(canBuy(getPlan("empresa_2_3")!, "empresa")).toBe(true);
    expect(canBuy(getPlan("individual")!, "empresa")).toBe(true);
    expect(canBuy(getPlan("individual")!, "individual")).toBe(true);
  });

  it("sugere a menor faixa que comporta a equipe", () => {
    expect(suggestedPlan("empresa", 1)).toBe("empresa_2_3");
    expect(suggestedPlan("empresa", 3)).toBe("empresa_2_3");
    expect(suggestedPlan("empresa", 4)).toBe("empresa_4_6");
    expect(suggestedPlan("empresa", 10)).toBe("empresa_7_10");
    // Passou do máximo: a maior faixa; o servidor recusa e explica
    expect(suggestedPlan("empresa", 11)).toBe("empresa_7_10");
    expect(suggestedPlan("individual", 1)).toBe("individual");
  });

  it("avisa só a conta Empresa que escolhe o Individual, enquanto o Empresa não se vende", () => {
    expect(leavesEmpresaWarning("empresa", "individual")).toBe(
      "Sua conta passa a ser Individual. Por enquanto, não dá para voltar ao Empresa depois.",
    );
    expect(leavesEmpresaWarning("empresa", "empresa_2_3")).toBeNull();
    expect(leavesEmpresaWarning("individual", "individual")).toBeNull();
    // Com o Empresa à venda dá para voltar: nada a avisar
    expect(leavesEmpresaWarning("empresa", "individual", true)).toBeNull();
  });

  it("a escolha na URL aceita a faixa Empresa só na conta Empresa", () => {
    const params = new URLSearchParams("plano=empresa_4_6&periodo=a");
    expect(parseSiteChoice(params)).toBeNull();
    expect(parseSiteChoice(params, "empresa")).toEqual({ planId: "empresa_4_6", interval: "year", autoAgenda: false });
  });
});
