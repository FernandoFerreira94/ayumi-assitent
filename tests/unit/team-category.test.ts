import { describe, expect, it } from "vitest";
import type { PaymentView } from "@/features/appointments/payment";
import { teamCategory } from "@/features/appointments/team-category";

const now = new Date("2030-01-07T12:00:00Z");
const pay = (state: PaymentView["state"] = "unpaid", requestedCents = 0): PaymentView => ({
  state,
  label: "",
  method: null,
  paidCents: 0,
  remainingCents: 8000,
  requestedCents,
});
const of = (status: Parameters<typeof teamCategory>[0]["status"], payment = pay(), cancelAskedAt: Date | null = null) =>
  teamCategory({ status, payment, cancelAskedAt, priceCents: 8000, startsAt: new Date("2030-01-07T15:00:00Z") }, now);

describe("categoria do card da equipe", () => {
  it("uma por situação", () => {
    expect(of("done")).toEqual({ key: "done", text: "Atendido" });
    expect(of("confirmed")).toEqual({ key: "confirmed", text: "Confirmado" });
    expect(of("pending_confirmation")).toEqual({ key: "pending", text: "Aguardando confirmação" });
    expect(of("reschedule_requested")).toEqual({ key: "pending", text: "Quer remarcar" });
    expect(of("reschedule_requested", pay(), now)).toEqual({ key: "pending", text: "Quer cancelar" });
    expect(of("no_show")).toEqual({ key: "off", text: "Faltou" });
    expect(of("cancelled")).toEqual({ key: "off", text: "Cancelado" });
  });

  it("falta sinal vence pendente e confirmado; pedido do valor todo é pagamento", () => {
    for (const status of ["pending_confirmation", "confirmed"] as const)
      expect(of(status, pay("deposit_requested", 3000))).toEqual({ key: "signal", text: "Falta sinal" });
    expect(of("confirmed", pay("deposit_requested", 8000))).toEqual({ key: "signal", text: "Falta pagamento" });
  });

  it("atendido e faltou vencem o sinal pedido", () => {
    expect(of("done", pay("deposit_requested", 3000)).key).toBe("done");
    expect(of("no_show", pay("deposit_requested", 3000)).key).toBe("off");
  });
});
