import { describe, expect, it } from "vitest";
import {
  AUTO_AGENDA_AVAILABLE,
  EXTRA_PROFESSIONAL_CENTS,
  LAUNCH_FREE,
  PACKS,
  PLANS,
  autoAgendaFor,
  getPlan,
  monthlyEquivalentCents,
  priceCents,
} from "@/features/billing/plans";
import { billingEnabled, isCourtesyEmail } from "@/features/billing/flags";

describe("plans.json", () => {
  it("preços em centavos conforme a decisão de 07/12", () => {
    const byId = Object.fromEntries(PLANS.map((p) => [p.id, [p.monthCents, p.yearCents]]));
    expect(byId).toEqual({
      individual: [3990, 39900],
      empresa_2_3: [12990, 129900],
      empresa_4_6: [21990, 219900],
      empresa_7_10: [35990, 359900],
    });
    expect(EXTRA_PROFESSIONAL_CENTS).toBe(3490);
  });

  it("Agenda automática por plano, anual = 10x", () => {
    expect(autoAgendaFor("individual")).toEqual({ monthCents: 3990, yearCents: 39900 });
    expect(autoAgendaFor("empresa_2_3")).toEqual({ monthCents: 8490, yearCents: 84900 });
    expect(autoAgendaFor("empresa_4_6")).toEqual({ monthCents: 17990, yearCents: 179900 });
    expect(autoAgendaFor("empresa_7_10")).toEqual({ monthCents: 30490, yearCents: 304900 });
  });

  it("tudo vendável e disponível, lançamento grátis", () => {
    expect(PLANS.every((p) => p.sellable && p.available)).toBe(true);
    expect(AUTO_AGENDA_AVAILABLE).toBe(true);
    expect(LAUNCH_FREE).toBe(true);
  });

  it("anual = 10x mensal em todos os planos", () => {
    for (const p of PLANS) expect(p.yearCents).toBe(p.monthCents * 10);
  });

  it("pacotes avulsos", () => {
    expect(PACKS).toEqual([
      { messages: 500, cents: 4490 },
      { messages: 1000, cents: 8490 },
    ]);
  });

  it("getPlan, priceCents e equivalente mensal", () => {
    const individual = getPlan("individual")!;
    expect(getPlan("nao_existe")).toBeNull();
    expect(priceCents(individual, "month")).toBe(3990);
    expect(priceCents(individual, "year")).toBe(39900);
    expect(monthlyEquivalentCents(individual, "month")).toBe(3990);
    expect(monthlyEquivalentCents(individual, "year")).toBe(3325);
  });
});

describe("flags", () => {
  it("isCourtesyEmail ignora caixa e espaços", () => {
    const env = { BILLING_COURTESY_EMAILS: " A@x.com, b@y.com " };
    expect(isCourtesyEmail("a@X.COM", env)).toBe(true);
    expect(isCourtesyEmail("b@y.com", env)).toBe(true);
    expect(isCourtesyEmail("c@y.com", env)).toBe(false);
  });

  it("lista ausente ou vazia = false", () => {
    expect(isCourtesyEmail("a@x.com", {})).toBe(false);
    expect(isCourtesyEmail("a@x.com", { BILLING_COURTESY_EMAILS: "" })).toBe(false);
  });

  it("billingEnabled só com 'true'", () => {
    expect(billingEnabled({})).toBe(false);
    expect(billingEnabled({ BILLING_ENABLED: "true" })).toBe(true);
    expect(billingEnabled({ BILLING_ENABLED: "1" })).toBe(false);
  });
});
