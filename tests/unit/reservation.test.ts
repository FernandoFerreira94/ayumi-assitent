import { describe, expect, it } from "vitest";
import { depositWord, isFullRequest, isReserved } from "@/features/appointments/reservation";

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
