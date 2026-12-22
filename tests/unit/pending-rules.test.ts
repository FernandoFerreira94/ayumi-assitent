import { describe, expect, it } from "vitest";
import { currentIntent, pendingMarker, pendingText } from "@/features/messaging/pending-rules";

const now = new Date("2026-11-11T09:00:00Z");
const appt = {
  status: "confirmed",
  startsAt: new Date("2026-11-11T13:00:00Z"),
  clientName: "Bia Souza",
  fullName: false,
};

describe("resposta guardada à noite", () => {
  it("monta o texto na hora de sair", () => {
    expect(pendingText(pendingMarker("confirm"), appt, now)).toContain("de hoje às 10:00 está confirmado");
  });
  it("não sai se o estado mudou, o horário passou ou o marcador é estranho", () => {
    expect(pendingText("@confirm", { ...appt, status: "cancelled" }, now)).toBeNull();
    expect(pendingText("@cancel", appt, now)).toBeNull();
    expect(pendingText("@confirm", appt, new Date("2026-11-11T14:00:00Z"))).toBeNull();
    expect(pendingText("@xyz", appt, now)).toBeNull();
  });
  it("texto antigo (de antes do marcador) sai como está", () => {
    expect(pendingText("Oba, confirmado", appt, now)).toBe("Oba, confirmado");
  });
});

describe("intenção atual do horário", () => {
  it("separa cancelar de remarcar pelo cancel_asked_at, no mesmo status", () => {
    const at = new Date("2026-11-11T09:00:00Z");
    expect(currentIntent({ status: "confirmed", cancelAskedAt: null })).toBe("confirm");
    expect(currentIntent({ status: "reschedule_requested", cancelAskedAt: at })).toBe("cancel");
    expect(currentIntent({ status: "reschedule_requested", cancelAskedAt: null })).toBe("reschedule");
    expect(currentIntent({ status: "pending_confirmation", cancelAskedAt: null })).toBeNull();
  });
  it("a resposta da noite de cancelar ainda sai quando o status é o do pedido", () => {
    const pedido = { ...appt, status: "reschedule_requested" };
    expect(pendingText("@cancel", pedido, now)).toContain("cancelar");
  });
});
