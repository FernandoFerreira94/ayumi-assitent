import { describe, expect, it } from "vitest";
import {
  canEditDetails,
  identityLock,
  moneyLock,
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

describe("Editar agendamento: travas do caixa", () => {
  const base = { status: "confirmed", oldPriceCents: 10100, paidAt: null, paidCents: 0 };
  it("valor igual sempre passa (observação, duração)", () => {
    expect(moneyLock({ ...base, status: "done", newPriceCents: 10100, paidAt: new Date() })).toBeNull();
  });
  it("concluído e pago não baixam o valor, mas sobem (valor adicional)", () => {
    expect(moneyLock({ ...base, status: "done", newPriceCents: 9000 })).toBe("PRICE_LOCKED_DONE");
    expect(moneyLock({ ...base, newPriceCents: 9000, paidAt: new Date() })).toBe("PRICE_LOCKED_PAID");
    expect(moneyLock({ ...base, status: "done", newPriceCents: 12000 })).toBeNull();
    expect(moneyLock({ ...base, newPriceCents: 12000, paidAt: new Date() })).toBeNull();
  });
  it("subir em concluído entra no caixa; em pago sai de Pago; nos outros nada muda", () => {
    const up = { oldPriceCents: 10100, newPriceCents: 12100 };
    expect(raiseEffect({ ...up, status: "done", paidAt: null })).toBe("receive");
    expect(raiseEffect({ ...up, status: "done", paidAt: new Date() })).toBe("receive");
    expect(raiseEffect({ ...up, status: "confirmed", paidAt: new Date() })).toBe("unmark");
    expect(raiseEffect({ ...up, status: "confirmed", paidAt: null })).toBeNull();
    expect(raiseEffect({ ...up, newPriceCents: 10100, status: "done", paidAt: null })).toBeNull();
  });
  it("com sinal o total não fica abaixo do pago", () => {
    expect(moneyLock({ ...base, paidCents: 3000, newPriceCents: 2000 })).toBe("PRICE_BELOW_PAID");
    expect(moneyLock({ ...base, paidCents: 3000, newPriceCents: 3000 })).toBeNull();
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
  it("pacote trava cliente e serviço; pagamento no extrato trava só a cliente", () => {
    const base = { packaged: false, ledgerRows: 0, paidAt: null, changesClient: false, changesServices: false };
    expect(identityLock({ ...base, packaged: true, changesClient: true })).toBe("PACKAGE_LOCKED");
    expect(identityLock({ ...base, packaged: true, changesServices: true })).toBe("PACKAGE_LOCKED");
    expect(identityLock({ ...base, ledgerRows: 2, changesClient: true })).toBe("CLIENT_LOCKED_PAID");
    expect(identityLock({ ...base, paidAt: new Date(), changesClient: true })).toBe("CLIENT_LOCKED_PAID");
    expect(identityLock({ ...base, ledgerRows: 2, changesServices: true })).toBeNull();
    expect(identityLock({ ...base, packaged: true, ledgerRows: 2 })).toBeNull();
  });
  it("compara a lista de serviços na ordem", () => {
    expect(sameServices(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameServices(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameServices(["a"], ["a", "b"])).toBe(false);
  });
});
