import { describe, expect, it } from "vitest";
import {
  canEditDetails,
  identityLock,
  lowerCredit,
  priceAfterEdit,
  raiseEffect,
  sameServices,
  servicesSubtotal,
} from "@/features/appointments/edit-details";

// O print do usuário: serviço R$ 60, 15% de desconto (R$ 9), + R$ 50 de adicional = R$ 101
const cur = { priceCents: 10100, discountCents: 900, extraCents: 5000 };

describe("Editar agendamento: valor", () => {
  it("subtotal dos serviços sai do total", () => {
    expect(servicesSubtotal(cur)).toBe(6000);
  });

  it("troca desconto e adicional sobre o valor dos serviços", () => {
    expect(priceAfterEdit(cur, { discount: { kind: "pct", value: 10 }, extraCents: 2000 }, false)).toEqual({
      discountCents: 600,
      priceCents: 7400,
    });
    expect(priceAfterEdit(cur, { discount: null, extraCents: 0 }, false)).toEqual({ discountCents: 0, priceCents: 6000 });
    // desconto em R$ nunca passa dos serviços
    expect(priceAfterEdit(cur, { discount: { kind: "brl", value: 99999 }, extraCents: 0 }, false).priceCents).toBe(0);
  });

  it("com pacote o desconto fica, só o adicional muda", () => {
    expect(priceAfterEdit(cur, { discount: null, extraCents: 1000 }, true)).toEqual({ discountCents: 900, priceCents: 6100 });
  });
});

describe("Editar agendamento: caixa (nada trava)", () => {
  it("baixar abaixo do que ela pagou: a diferença vira crédito", () => {
    expect(lowerCredit({ paidCents: 8000, newPriceCents: 6000 })).toBe(2000);
    // só o sinal e o total caiu abaixo dele
    expect(lowerCredit({ paidCents: 3000, newPriceCents: 2000 })).toBe(1000);
    expect(lowerCredit({ paidCents: 3000, newPriceCents: 3000 })).toBe(0);
    expect(lowerCredit({ paidCents: 0, newPriceCents: 2000 })).toBe(0);
  });
  it("subir em concluído entra no caixa; em pago sai de Pago; nos outros nada muda", () => {
    const up = { oldPriceCents: 10100, newPriceCents: 12100 };
    expect(raiseEffect({ ...up, status: "done", paidAt: null })).toBe("receive");
    expect(raiseEffect({ ...up, status: "done", paidAt: new Date() })).toBe("receive");
    expect(raiseEffect({ ...up, status: "confirmed", paidAt: new Date() })).toBe("unmark");
    expect(raiseEffect({ ...up, status: "confirmed", paidAt: null })).toBeNull();
    expect(raiseEffect({ ...up, newPriceCents: 10100, status: "done", paidAt: null })).toBeNull();
  });
  it("cancelado e faltou não editam", () => {
    expect(canEditDetails("cancelled")).toBe(false);
    expect(canEditDetails("no_show")).toBe(false);
    expect(canEditDetails("done")).toBe(true);
  });
});

describe("Editar agendamento: cliente e serviços", () => {
  it("serviços novos refazem o desconto sobre o subtotal novo e mantêm o adicional", () => {
    // 15% de R$ 120 = R$ 18; 120 − 18 + 50 = 152
    expect(priceAfterEdit(cur, { discount: { kind: "pct", value: 15 }, extraCents: 5000 }, false, 12000)).toEqual({
      discountCents: 1800,
      priceCents: 15200,
    });
  });
  it("pacote trava cliente e serviço; concluído trava só a cliente; pagamento não trava", () => {
    const base = { packaged: false, status: "confirmed", changesClient: false, changesServices: false };
    expect(identityLock({ ...base, packaged: true, changesClient: true })).toBe("PACKAGE_LOCKED");
    expect(identityLock({ ...base, packaged: true, changesServices: true })).toBe("PACKAGE_LOCKED");
    expect(identityLock({ ...base, status: "done", changesClient: true })).toBe("CLIENT_LOCKED_DONE");
    expect(identityLock({ ...base, status: "done", changesServices: true })).toBeNull();
    expect(identityLock({ ...base, changesClient: true })).toBeNull();
    expect(identityLock({ ...base, packaged: true })).toBeNull();
  });
  it("compara a lista de serviços na ordem", () => {
    expect(sameServices(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameServices(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameServices(["a"], ["a", "b"])).toBe(false);
  });
});
