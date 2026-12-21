import { describe, expect, it } from "vitest";
import { statusLabel } from "@/features/appointments/status-label";

const now = new Date("2026-12-07T12:00:00Z");
const future = new Date("2026-12-08T12:00:00Z");
const base = { status: "pending_confirmation", startsAt: future, depositRequestedCents: null, paidCents: 0 };

describe("statusLabel", () => {
  it("reserva (pendente com pagamento pedido e não pago): Reservado, tom wait", () => {
    const a = { ...base, depositRequestedCents: 3000 };
    expect(statusLabel(a, now)).toMatchObject({ text: "Reservado · aguardando pagamento", tone: "wait" });
    expect(statusLabel(a, now, true)).toMatchObject({ text: "Reservado", tone: "wait" });
  });

  it("pendente sem pedido: Aguardando confirmação", () => {
    expect(statusLabel(base, now)).toMatchObject({ text: "Aguardando confirmação", tone: "wait" });
  });

  it("pendente com pedido já pago deixa de ser reserva", () => {
    expect(statusLabel({ ...base, depositRequestedCents: 3000, paidCents: 3000 }, now).text).toBe(
      "Aguardando confirmação",
    );
  });

  it("confirmado: Confirmado, tom ok", () => {
    expect(statusLabel({ ...base, status: "confirmed" }, now)).toMatchObject({ text: "Confirmado", tone: "ok" });
  });

  it("demais situações", () => {
    expect(statusLabel({ ...base, status: "cancelled" }, now)).toMatchObject({ text: "Cancelado", tone: "fail" });
    expect(statusLabel({ ...base, status: "no_show" }, now)).toMatchObject({ text: "Faltou", tone: "fail" });
    expect(statusLabel({ ...base, status: "done" }, now)).toMatchObject({ text: "Concluído", tone: "muted" });
    expect(statusLabel({ ...base, status: "reschedule_requested" }, now)).toMatchObject({
      text: "Quer remarcar",
      tone: "wait",
    });
  });

  it("expõe reserved: true só na reserva", () => {
    expect(statusLabel({ ...base, depositRequestedCents: 3000 }, now).reserved).toBe(true);
    expect(statusLabel(base, now).reserved).toBe(false);
    expect(statusLabel({ ...base, status: "confirmed" }, now).reserved).toBe(false);
  });

  it("horário no passado com pedido não pago não é reserva", () => {
    const a = { ...base, startsAt: new Date("2026-12-06T12:00:00Z"), depositRequestedCents: 3000 };
    expect(statusLabel(a, now)).toMatchObject({ text: "Aguardando confirmação", tone: "wait", reserved: false });
  });

  it("pagamento parcial continua Reservado", () => {
    const a = { ...base, depositRequestedCents: 3000, paidCents: 1000 };
    expect(statusLabel(a, now).reserved).toBe(true);
  });

  it("status desconhecido usa texto genérico, não o código do banco", () => {
    expect(statusLabel({ ...base, status: "xyz" }, now)).toEqual({
      text: "Status desconhecido",
      tone: "muted",
      reserved: false,
    });
  });

  it("pedido de remarcar: Quer remarcar; com cancel_asked_at: Quer cancelar", () => {
    const a = { ...base, status: "reschedule_requested" };
    expect(statusLabel(a, now)).toMatchObject({ text: "Quer remarcar", tone: "wait" });
    expect(statusLabel({ ...a, cancelAskedAt: now }, now)).toMatchObject({ text: "Quer cancelar", tone: "wait" });
    expect(statusLabel({ ...a, cancelAskedAt: null }, now).text).toBe("Quer remarcar");
  });
});
