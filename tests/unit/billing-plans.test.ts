import { describe, expect, it } from "vitest";
import {
  AUTO_AGENDA_AVAILABLE,
  EXTRA_PROFESSIONAL_CENTS,
  LAUNCH_FREE,
  PACKS,
  PIX_DISCOUNT_PERCENT,
  PLANS,
  autoAgendaFor,
  autoAgendaPriceCents,
  getPlan,
  monthlyEquivalentCents,
  priceCents,
} from "@/features/billing/plans";
import { billingEnabled, checkoutOpen, isCourtesyEmail } from "@/features/billing/flags";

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

  it("só o Individual à venda no lançamento (Empresa fora), lançamento grátis", () => {
    expect(PLANS.filter((p) => p.sellable).map((p) => p.id)).toEqual(["individual"]);
    expect(PLANS.filter((p) => p.available).map((p) => p.id)).toEqual(["individual"]);
    // Agenda automática ainda não existe no app: fica "Em breve" (prancha meu plano e pacotes)
    expect(AUTO_AGENDA_AVAILABLE).toBe(false);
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

describe("desconto Pix", () => {
  const individual = getPlan("individual")!;
  const empresa = getPlan("empresa_2_3")!;

  it("constante em 5%", () => {
    expect(PIX_DISCOUNT_PERCENT).toBe(5);
  });

  it("plano base: Pix = floor(tabela * 95 / 100)", () => {
    expect(priceCents(individual, "month", "pix")).toBe(3790);
    expect(priceCents(individual, "year", "pix")).toBe(37905);
    expect(priceCents(empresa, "month", "pix")).toBe(Math.floor((12990 * 95) / 100));
    expect(priceCents(empresa, "year", "pix")).toBe(Math.floor((129900 * 95) / 100));
  });

  it("method omitido ou card = preço de tabela", () => {
    expect(priceCents(individual, "month")).toBe(3990);
    expect(priceCents(individual, "month", "card")).toBe(3990);
    expect(priceCents(individual, "year", "card")).toBe(39900);
  });

  it("Agenda automática com Pix, mensal e anual", () => {
    expect(autoAgendaPriceCents("empresa_2_3", "month")).toBe(8490);
    expect(autoAgendaPriceCents("empresa_2_3", "month", "card")).toBe(8490);
    expect(autoAgendaPriceCents("empresa_2_3", "month", "pix")).toBe(Math.floor((8490 * 95) / 100));
    expect(autoAgendaPriceCents("empresa_2_3", "year", "pix")).toBe(Math.floor((84900 * 95) / 100));
    expect(autoAgendaPriceCents("individual", "year", "pix")).toBe(37905);
  });

  it("equivalente mensal respeita o método", () => {
    expect(monthlyEquivalentCents(individual, "month", "pix")).toBe(3790);
    expect(monthlyEquivalentCents(individual, "year", "pix")).toBe(Math.round(37905 / 12));
    expect(monthlyEquivalentCents(individual, "year")).toBe(3325);
  });

  it("pacotes e profissional extra não têm desconto", () => {
    expect(PACKS.map((p) => p.cents)).toEqual([4490, 8490]);
    expect(EXTRA_PROFESSIONAL_CENTS).toBe(3490);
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

  it("checkoutOpen: chave própria do cadastro, ou a cobrança inteira ligada", () => {
    expect(checkoutOpen({})).toBe(false);
    expect(checkoutOpen({ BILLING_CHECKOUT_ENABLED: "true" })).toBe(true);
    expect(checkoutOpen({ BILLING_CHECKOUT_ENABLED: "1" })).toBe(false);
    expect(checkoutOpen({ BILLING_ENABLED: "true" })).toBe(true);
    expect(billingEnabled({ BILLING_CHECKOUT_ENABLED: "true" })).toBe(false);
  });
});
