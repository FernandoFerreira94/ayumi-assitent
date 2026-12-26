import { describe, expect, it } from "vitest";
import { discountedCents, fullCents, offerFor, offerPendingChange, type OfferSub } from "@/features/billing/offer";
import { autoAgendaPriceCents } from "@/features/billing/plans";

const now = new Date("2026-12-20T12:00:00Z");
const DAY = 86_400_000;
const sub: OfferSub = {
  planId: "individual",
  interval: "month",
  autoAgenda: false,
  amountCents: 3990,
  pendingChange: null,
  status: "active",
  cancelAtPeriodEnd: false,
  nextPaymentAt: new Date("2027-01-07T12:00:00Z"),
  currentPeriodEnd: new Date("2027-01-07T12:00:00Z"),
};
const free = { usedBefore: false, inCourtesy: false };

describe("desconto da proposta", () => {
  it.each([
    ["individual", 3990, 3391],
    ["empresa_2_3", 12990, 11041],
    ["empresa_4_6", 21990, 18691],
    ["empresa_7_10", 35990, 30591],
  ] as const)("%s: 15%% para baixo", (planId, full, off) => {
    expect(discountedCents({ planId, interval: "month", autoAgenda: false, amountCents: full })).toBe(off);
  });

  it("não desconta a Agenda automática", () => {
    const add = autoAgendaPriceCents("individual", "month");
    expect(discountedCents({ planId: "individual", interval: "month", autoAgenda: true, amountCents: 3990 + add })).toBe(3391 + add);
  });

  it("descida agendada continua, com a marca da proposta", () => {
    const down = { planId: "individual", interval: "month", autoAgenda: false, amountCents: 3990, requestedAt: "2026-12-01T00:00:00.000Z" } as const;
    expect(offerPendingChange({ ...sub, planId: "empresa_2_3", amountCents: 12990, pendingChange: down }, now)).toEqual({
      ...down,
      requestedAt: now.toISOString(),
      offer: { fullCents: 12990 },
    });
  });

  it("sem descida, a volta é o próprio plano pelo valor cheio", () => {
    expect(offerPendingChange(sub, now)).toEqual({
      planId: "individual",
      interval: "month",
      autoAgenda: false,
      amountCents: 3990,
      requestedAt: now.toISOString(),
      offer: { fullCents: 3990 },
    });
  });

  it("valor cheio: o da proposta enquanto há desconto, senão o cobrado", () => {
    expect(fullCents(sub)).toBe(3990);
    expect(fullCents({ amountCents: 3391, pendingChange: offerPendingChange(sub, now) })).toBe(3990);
  });
});

describe("quem vê a proposta", () => {
  it("mensal em dia, sem uso: valores cheio e com desconto", () => {
    expect(offerFor(sub, free, now)).toEqual({ fullCents: 3990, discountedCents: 3391 });
  });

  it.each([
    ["anual", { interval: "year" }, free],
    ["cobrança recusada", { status: "past_due" }, free],
    ["cancelamento agendado", { cancelAtPeriodEnd: true }, free],
    ["já usada", {}, { ...free, usedBefore: true }],
    ["cortesia em curso", {}, { ...free, inCourtesy: true }],
  ] as const)("%s: sem proposta", (_, patch, c) => {
    expect(offerFor({ ...sub, ...patch } as OfferSub, c, now)).toBeNull();
  });

  it("nova cobrança a até 85 dias; com 86, não", () => {
    // Nova cobrança = próxima + 14 dias
    const at = (days: number) => ({ ...sub, nextPaymentAt: new Date(now.getTime() + (days - 14) * DAY) });
    expect(offerFor(at(85), free, now)).not.toBeNull();
    expect(offerFor(at(86), free, now)).toBeNull();
  });
});
