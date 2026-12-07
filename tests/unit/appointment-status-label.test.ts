import { describe, expect, it } from "vitest";
import { statusLabel } from "@/features/appointments/status-label";

const now = new Date("2026-12-07T12:00:00Z");
const future = new Date("2026-12-08T12:00:00Z");
const base = { status: "pending_confirmation", startsAt: future, depositRequestedCents: null, paidCents: 0 };

describe("statusLabel", () => {
  it("reserva (pendente com pagamento pedido e não pago): Reservado, tom wait", () => {
    const a = { ...base, depositRequestedCents: 3000 };
    expect(statusLabel(a, now)).toEqual({ text: "Reservado · aguardando pagamento", tone: "wait" });
    expect(statusLabel(a, now, true)).toEqual({ text: "Reservado", tone: "wait" });
  });

  it("pendente sem pedido: Aguardando confirmação", () => {
    expect(statusLabel(base, now)).toEqual({ text: "Aguardando confirmação", tone: "wait" });
  });

  it("pendente com pedido já pago deixa de ser reserva", () => {
    expect(statusLabel({ ...base, depositRequestedCents: 3000, paidCents: 3000 }, now).text).toBe(
      "Aguardando confirmação",
    );
  });

  it("confirmado: Confirmado, tom ok", () => {
    expect(statusLabel({ ...base, status: "confirmed" }, now)).toEqual({ text: "Confirmado", tone: "ok" });
  });

  it("demais situações", () => {
    expect(statusLabel({ ...base, status: "cancelled" }, now)).toEqual({ text: "Cancelado", tone: "fail" });
    expect(statusLabel({ ...base, status: "no_show" }, now)).toEqual({ text: "Faltou", tone: "fail" });
    expect(statusLabel({ ...base, status: "done" }, now)).toEqual({ text: "Concluído", tone: "muted" });
    expect(statusLabel({ ...base, status: "reschedule_requested" }, now)).toEqual({
      text: "Quer remarcar",
      tone: "wait",
    });
  });
});
