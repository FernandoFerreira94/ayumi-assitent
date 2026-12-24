import { describe, expect, it } from "vitest";
import { mainAction } from "@/features/appointments/main-action";

const startsAt = new Date("2030-04-10T13:00:00Z");
const before = new Date("2030-04-09T13:00:00Z");
const after = new Date("2030-04-10T14:00:00Z");

describe("mainAction", () => {
  it("confirmado e futuro: sem botão principal (era o 'Concluir' indevido)", () => {
    expect(mainAction({ status: "confirmed", past: false, startsAt, now: before })).toBeNull();
  });
  it("confirmado que já começou: Concluir", () => {
    expect(mainAction({ status: "confirmed", past: false, startsAt, now: after })).toBe("conclude");
  });
  it("aguardando, fora de Pendências: Confirmar", () => {
    expect(mainAction({ status: "pending_confirmation", past: false, startsAt, now: before })).toBe("confirm");
  });
  it("quer remarcar: a ação principal é a do pedido, não confirmar o dia antigo", () => {
    expect(mainAction({ status: "reschedule_requested", past: false, startsAt, now: before })).toBe("reschedule");
  });
  it("em Pendências (past): Concluir mesmo sem confirmação", () => {
    expect(mainAction({ status: "pending_confirmation", past: true, startsAt, now: after })).toBe("conclude");
  });
  it("fechado: nada", () => {
    for (const status of ["done", "cancelled", "no_show"] as const)
      expect(mainAction({ status, past: false, startsAt, now: after })).toBeNull();
  });

  it("pedido de cancelar futuro: a ação principal é cancelar", () => {
    expect(
      mainAction({ status: "reschedule_requested", past: false, startsAt, now: before, cancelAsked: true }),
    ).toBe("cancel");
  });
});
