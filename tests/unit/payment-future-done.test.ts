import { describe, expect, it } from "vitest";
import { paymentState, paymentView } from "@/features/appointments/payment";

const now = new Date("2030-04-09T12:00:00Z");
const future = new Date("2030-04-10T13:00:00Z");
const past = new Date("2030-04-08T13:00:00Z");
const base = { paidAt: null, status: "done", priceCents: 8900, paidCents: 0 };

describe("selo de pagamento x horário", () => {
  it("concluído de horário futuro NÃO é 'pago no atendimento'", () => {
    expect(paymentState({ ...base, startsAt: future, now })).toBe("unpaid");
    expect(paymentView({ ...base, startsAt: future, now, paymentMethod: null }).label).toBe("A pagar");
  });
  it("concluído que já aconteceu continua 'pago no atendimento'", () => {
    expect(paymentState({ ...base, startsAt: past, now })).toBe("on_service");
  });
  it("pagamento real marcado antes continua valendo em horário futuro", () => {
    expect(
      paymentState({ ...base, status: "confirmed", paidAt: new Date("2030-04-09T10:00:00Z"), startsAt: future, now }),
    ).toBe("advance");
  });
});
