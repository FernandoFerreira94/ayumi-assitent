import { describe, expect, it } from "vitest";
import { hasPixKey } from "@/features/payments/payout";
import { canRequestDeposit, depositOffer, validDepositCents } from "@/features/payments/deposit-request";

const now = new Date("2026-12-21T12:00:00Z");
const base = {
  status: "pending_confirmation",
  startsAt: new Date("2026-12-23T13:00:00Z"),
  requestedCents: null,
  paidCents: 0,
  owedCents: 8000,
};

describe("hasPixKey", () => {
  it("só conta chave com texto", () => {
    expect(hasPixKey({ pixKey: "ana@pix.com" })).toBe(true);
    expect(hasPixKey({ pixKey: "   " })).toBe(false);
    expect(hasPixKey({ pixKey: null })).toBe(false);
    expect(hasPixKey(null)).toBe(false);
    expect(hasPixKey(undefined)).toBe(false);
  });
});

describe("canRequestDeposit", () => {
  it("horário pendente, futuro, sem pedido e sem nada pago", () => {
    expect(canRequestDeposit(base, now)).toBe(true);
  });
  it("horário confirmado também pode pedir sinal (só vale o que ainda não foi pedido nem pago)", () => {
    expect(canRequestDeposit({ ...base, status: "confirmed" }, now)).toBe(true);
    expect(canRequestDeposit({ ...base, status: "confirmed", requestedCents: 2000 }, now)).toBe(false);
    expect(canRequestDeposit({ ...base, status: "confirmed", paidCents: 500 }, now)).toBe(false);
  });
  it("não oferece com sinal já pedido, algo pago, cancelado, passado ou nada a pagar", () => {
    expect(canRequestDeposit({ ...base, requestedCents: 2000 }, now)).toBe(false);
    expect(canRequestDeposit({ ...base, paidCents: 500 }, now)).toBe(false);
    expect(canRequestDeposit({ ...base, status: "cancelled" }, now)).toBe(false);
    expect(canRequestDeposit({ ...base, startsAt: new Date("2026-12-21T11:00:00Z") }, now)).toBe(false);
    expect(canRequestDeposit({ ...base, owedCents: 0 }, now)).toBe(false);
  });
});

describe("validDepositCents", () => {
  it("inteiro maior que zero e até o que a cliente deve", () => {
    expect(validDepositCents(1, 8000)).toBe(true);
    expect(validDepositCents(8000, 8000)).toBe(true);
    expect(validDepositCents(0, 8000)).toBe(false);
    expect(validDepositCents(8001, 8000)).toBe(false);
    expect(validDepositCents(10.5, 8000)).toBe(false);
    expect(validDepositCents("2000", 8000)).toBe(false);
  });
});

describe("depositOffer", () => {
  it("sugere a % do estabelecimento sobre o que a cliente deve, arredondada em reais", () => {
    expect(depositOffer(base, 30, now)).toEqual({ suggestedCents: 2400, maxCents: 8000 });
    expect(depositOffer({ ...base, owedCents: 4450 }, 30, now)).toEqual({ suggestedCents: 1300, maxCents: 4450 });
    expect(depositOffer({ ...base, owedCents: 4450 }, 100, now)).toEqual({ suggestedCents: 4450, maxCents: 4450 });
  });
  it("null quando não dá para pedir", () => {
    expect(depositOffer({ ...base, requestedCents: 2000 }, 30, now)).toBeNull();
  });
});
