import { describe, expect, it } from "vitest";
import { MP_GUIDE_STEPS, mpGuideProgress, mpGuideStatus } from "@/features/payments/mp-guide";

const none = { hasAccount: false, active: false, testedPaid: false };

describe("guia do Mercado Pago", () => {
  it("sem conta: nada feito, abre o passo 1", () => {
    expect(mpGuideProgress(none)).toEqual({ done: 0, total: 4, firstOpen: "conta" });
    expect(mpGuideStatus("pix", none)).toBe("todo");
  });

  it("conectado sem teste: conta e conectar feitos, chave Pix para conferir, abre o 2", () => {
    const f = { hasAccount: true, active: true, testedPaid: false };
    expect(mpGuideStatus("conta", f)).toBe("done");
    expect(mpGuideStatus("pix", f)).toBe("check");
    expect(mpGuideStatus("conectar", f)).toBe("done");
    expect(mpGuideProgress(f)).toEqual({ done: 2, total: 4, firstOpen: "pix" });
  });

  it("acesso caído: a conta existe, mas conectar volta a faltar", () => {
    const f = { hasAccount: true, active: false, testedPaid: false };
    expect(mpGuideStatus("conta", f)).toBe("done");
    expect(mpGuideStatus("conectar", f)).toBe("todo");
  });

  it("já recebeu sinal pelo Mercado Pago: a chave Pix existe e o teste está feito", () => {
    const f = { hasAccount: true, active: true, testedPaid: true };
    expect(mpGuideProgress(f)).toEqual({ done: 4, total: 4, firstOpen: null });
  });

  it("todo passo tem título, dica e itens", () => {
    for (const s of MP_GUIDE_STEPS) {
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.hint.length).toBeGreaterThan(0);
      expect(s.items.length).toBeGreaterThan(0);
    }
  });
});
