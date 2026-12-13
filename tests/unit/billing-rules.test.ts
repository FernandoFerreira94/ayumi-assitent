import { describe, expect, it } from "vitest";
import { mapPreapprovalStatus, matchesPlan, type SubStatus } from "@/features/billing/rules";

describe("mapPreapprovalStatus", () => {
  it("traduz o status lido no Mercado Pago", () => {
    expect(mapPreapprovalStatus("authorized", "pending")).toBe("active");
    expect(mapPreapprovalStatus("authorized", "past_due")).toBe("active");
    expect(mapPreapprovalStatus("paused", "active")).toBe("past_due");
    expect(mapPreapprovalStatus("cancelled", "active")).toBe("canceled");
    expect(mapPreapprovalStatus("cancelled", "pending")).toBe("canceled");
  });

  it("pending mantém o estado atual", () => {
    const all: SubStatus[] = ["pending", "active", "past_due", "canceled", "expired"];
    for (const s of all) expect(mapPreapprovalStatus("pending", s)).toBe(s);
  });

  it("canceled e expired nunca voltam", () => {
    for (const mp of ["pending", "authorized", "paused", "cancelled"] as const) {
      expect(mapPreapprovalStatus(mp, "canceled")).toBe("canceled");
      expect(mapPreapprovalStatus(mp, "expired")).toBe("expired");
    }
  });
});

describe("matchesPlan", () => {
  const sub = { id: "11111111-1111-4111-8111-111111111111", planId: "individual", interval: "month" as const };
  const ok = { externalReference: sub.id, amountCents: 3990, currency: "BRL", interval: "month" as const };

  it("com Agenda automática espera plano + Agenda (do plans.json) e recusa o valor sem ela", () => {
    const withAgenda = { ...sub, autoAgenda: true };
    expect(matchesPlan(withAgenda, { ...ok, amountCents: 7980 })).toBe(true);
    expect(matchesPlan(withAgenda, ok)).toBe(false);
    expect(matchesPlan(sub, { ...ok, amountCents: 7980 })).toBe(false);
    expect(matchesPlan(withAgenda, { ...ok, amountCents: 7981 })).toBe(false);
  });

  it("aceita referência, valor, moeda e intervalo iguais", () => {
    expect(matchesPlan(sub, ok)).toBe(true);
    expect(
      matchesPlan({ ...sub, interval: "year" }, { ...ok, amountCents: 39900, interval: "year" }),
    ).toBe(true);
  });

  it("recusa valor diferente do plans.json", () => {
    expect(matchesPlan(sub, { ...ok, amountCents: 3991 })).toBe(false);
    expect(matchesPlan(sub, { ...ok, amountCents: 100 })).toBe(false);
  });

  it("recusa moeda diferente de BRL", () => {
    expect(matchesPlan(sub, { ...ok, currency: "USD" })).toBe(false);
  });

  it("recusa intervalo trocado", () => {
    expect(matchesPlan(sub, { ...ok, interval: "year" })).toBe(false);
    expect(matchesPlan({ ...sub, interval: "year" }, { ...ok, amountCents: 39900 })).toBe(false);
  });

  it("recusa referência de outra linha ou ausente", () => {
    expect(matchesPlan(sub, { ...ok, externalReference: "22222222-2222-4222-8222-222222222222" })).toBe(false);
    expect(matchesPlan(sub, { ...ok, externalReference: null })).toBe(false);
  });

  it("recusa plano desconhecido", () => {
    expect(matchesPlan({ ...sub, planId: "gratis" }, ok)).toBe(false);
  });
});
