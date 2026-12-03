import { describe, expect, it } from "vitest";
import { chargeExpiry, decideConfirmation } from "@/features/payments/confirm-rules";
import type { MpPayment } from "@/features/payments/gateway";

const charge = { id: "c1", amountCents: 3000 };
const acc = { mpUserId: "777" };
const pay = (over: Partial<MpPayment> = {}): MpPayment => ({
  id: "1",
  status: "approved",
  amountCents: 3000,
  currency: "BRL",
  externalReference: "c1",
  collectorId: "777",
  method: "pix",
  ...over,
});

describe("decideConfirmation", () => {
  it("confirma aprovado, BRL, valor exato, desta cobrança e desta conta", () => {
    expect(decideConfirmation(charge, pay(), acc)).toBe("confirm");
  });
  it("ignora cobrança ou conta de outro estabelecimento", () => {
    expect(decideConfirmation(charge, pay({ externalReference: "c2" }), acc)).toBe("ignore");
    expect(decideConfirmation(charge, pay({ collectorId: "888" }), acc)).toBe("ignore");
  });
  it("valor ou moeda diferente não confirma", () => {
    expect(decideConfirmation(charge, pay({ amountCents: 2500 }), acc)).toBe("mismatch");
    expect(decideConfirmation(charge, pay({ currency: "ARS" }), acc)).toBe("mismatch");
  });
  it("pendente continua esperando; estorno e chargeback anulam", () => {
    expect(decideConfirmation(charge, pay({ status: "pending" }), acc)).toBe("pending");
    expect(decideConfirmation(charge, pay({ status: "refunded" }), acc)).toBe("refund");
    expect(decideConfirmation(charge, pay({ status: "charged_back" }), acc)).toBe("refund");
  });
});

describe("chargeExpiry", () => {
  const now = new Date("2026-12-03T12:00:00Z");
  it("24 h quando o horário está longe", () => {
    expect(chargeExpiry(new Date("2026-12-10T12:00:00Z"), now)?.toISOString()).toBe("2026-12-04T12:00:00.000Z");
  });
  it("até 2 h antes quando o horário é amanhã cedo", () => {
    expect(chargeExpiry(new Date("2026-12-04T09:00:00Z"), now)?.toISOString()).toBe("2026-12-04T07:00:00.000Z");
  });
  it("sem tempo (menos de 30 min) = não cobra pela página", () => {
    expect(chargeExpiry(new Date("2026-12-03T14:20:00Z"), now)).toBeNull();
  });
});
