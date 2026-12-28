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
    ["individual", 3990, 3192],
    ["empresa_2_3", 12990, 10392],
    ["empresa_4_6", 21990, 17592],
    ["empresa_7_10", 35990, 28792],
  ] as const)("%s: 20%% para baixo", (planId, full, off) => {
    expect(discountedCents({ planId, interval: "month", autoAgenda: false, amountCents: full })).toBe(off);
  });

  it("não desconta a Agenda automática", () => {
    const add = autoAgendaPriceCents("individual", "month");
    expect(discountedCents({ planId: "individual", interval: "month", autoAgenda: true, amountCents: 3990 + add })).toBe(3192 + add);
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
    expect(fullCents({ amountCents: 3192, pendingChange: offerPendingChange(sub, now) })).toBe(3990);
  });
});

describe("quem vê a proposta", () => {
  it("mensal em dia, sem uso: valores cheio e com desconto", () => {
    expect(offerFor(sub, free, now)).toEqual({ fullCents: 3990, discountedCents: 3192 });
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

  it("a cobrança precisa estar a mais de um dia; sem data, sem proposta", () => {
    const at = (ms: number) => ({ ...sub, nextPaymentAt: new Date(now.getTime() + ms) });
    expect(offerFor(at(DAY + 60_000), free, now)).not.toBeNull();
    expect(offerFor(at(DAY), free, now)).toBeNull();
    expect(offerFor({ ...sub, nextPaymentAt: null, currentPeriodEnd: null }, free, now)).toBeNull();
  });
});
