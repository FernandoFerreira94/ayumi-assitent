import { describe, expect, it } from "vitest";
import { depositWord, isDepositOpen, isFullRequest, isReserved } from "@/features/appointments/reservation";

const now = new Date("2026-12-04T17:00:00Z");
const base = {
  status: "pending_confirmation",
  startsAt: new Date("2026-12-14T13:00:00Z"),
  depositRequestedCents: 3000,
  paidCents: 0,
};

describe("isReserved", () => {
  it("true: pendente, com pedido, sem pagamento, no futuro", () => expect(isReserved(base, now)).toBe(true));
  it("false: já confirmado", () => expect(isReserved({ ...base, status: "confirmed" }, now)).toBe(false));
  it("false: pedido já pago", () => expect(isReserved({ ...base, paidCents: 3000 }, now)).toBe(false));
  it("false: sem pedido", () => {
    expect(isReserved({ ...base, depositRequestedCents: null }, now)).toBe(false);
    expect(isReserved({ ...base, depositRequestedCents: 0 }, now)).toBe(false);
  });
  it("false: horário no passado", () =>
    expect(isReserved({ ...base, startsAt: new Date("2026-12-04T16:00:00Z") }, now)).toBe(false));
});

describe("isFullRequest", () => {
  it("pedido igual ao valor é pagamento total", () => expect(isFullRequest(12000, 12000)).toBe(true));
  it("sinal parcial não é", () => expect(isFullRequest(3000, 12000)).toBe(false));
  it("sem pedido não é", () => {
    expect(isFullRequest(null, 12000)).toBe(false);
    expect(isFullRequest(undefined, 12000)).toBe(false);
  });
});

describe("depositWord", () => {
  it("sinal", () => expect(depositWord(false)).toEqual({ noun: "sinal", Noun: "Sinal" }));
  it("pagamento", () => expect(depositWord(true)).toEqual({ noun: "pagamento", Noun: "Pagamento" }));
});

describe("isDepositOpen (sinal em aberto, pendente ou confirmado)", () => {
  const now = new Date("2026-12-21T12:00:00Z");
  const a = { status: "confirmed", startsAt: new Date("2026-12-23T12:00:00Z"), depositRequestedCents: 2000, paidCents: 0 };
  it("confirmado com sinal pedido e não pago está em aberto, mas não é reserva", () => {
    expect(isDepositOpen(a, now)).toBe(true);
    expect(isReserved(a, now)).toBe(false);
  });
  it("não vale pago, cancelado, passado ou sem pedido", () => {
    expect(isDepositOpen({ ...a, paidCents: 2000 }, now)).toBe(false);
    expect(isDepositOpen({ ...a, status: "cancelled" }, now)).toBe(false);
    expect(isDepositOpen({ ...a, startsAt: new Date("2026-12-21T11:00:00Z") }, now)).toBe(false);
    expect(isDepositOpen({ ...a, depositRequestedCents: null }, now)).toBe(false);
  });
});
