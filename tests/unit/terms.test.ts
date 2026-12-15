import { describe, expect, it } from "vitest";
import { rentDue, shareOf, validateTerms, type Terms } from "@/features/team/terms";

const base: Terms = {
  bond: "employee",
  commissionPct: null,
  salaryCents: null,
  salonPct: null,
  rentCents: null,
  rentPeriod: null,
  payoutTo: "salon",
  canOwnOffers: null,
};
const t = (p: Partial<Terms>): Terms => ({ ...base, ...p });

describe("divisão do valor recebido (shareOf)", () => {
  it("funcionária com 40% de comissão", () => {
    expect(shareOf(t({ commissionPct: 40 }), 10000)).toEqual({ professionalCents: 4000, salonCents: 6000 });
  });
  it("funcionária sem comissão: tudo do salão", () => {
    expect(shareOf(t({}), 10000)).toEqual({ professionalCents: 0, salonCents: 10000 });
  });
  it("parceira: o salão fica com 30%", () => {
    expect(shareOf(t({ bond: "partner", salonPct: 30 }), 10000)).toEqual({ professionalCents: 7000, salonCents: 3000 });
  });
  it("aluguel: os serviços são dela", () => {
    expect(shareOf(t({ bond: "rent", rentCents: 5000, rentPeriod: "day" }), 10000)).toEqual({
      professionalCents: 10000,
      salonCents: 0,
    });
  });
  it("arredonda a parte da profissional e a soma bate com o recebido", () => {
    const r = shareOf(t({ commissionPct: 33.33 }), 1000);
    expect(r).toEqual({ professionalCents: 333, salonCents: 667 });
    expect(r.professionalCents + r.salonCents).toBe(1000);
    const p = shareOf(t({ bond: "partner", salonPct: 33.33 }), 1001);
    expect(p.professionalCents + p.salonCents).toBe(1001);
  });
  it("nada recebido: zero para as duas", () => {
    expect(shareOf(t({ commissionPct: 40 }), 0)).toEqual({ professionalCents: 0, salonCents: 0 });
  });
});

describe("aluguel devido (rentDue)", () => {
  const rent = (rentCents: number, rentPeriod: Terms["rentPeriod"]) => t({ bond: "rent", rentCents, rentPeriod });
  it("por dia: valor x dias trabalhados", () => {
    expect(rentDue(rent(5000, "day"), ["2026-11-03", "2026-11-04", "2026-11-10"])).toBe(15000);
  });
  it("dias repetidos contam uma vez", () => {
    expect(rentDue(rent(5000, "day"), ["2026-11-03", "2026-11-03"])).toBe(5000);
  });
  it("por semana: valor x semanas ISO com trabalho", () => {
    // seg 02/11 e sex 06/11 na mesma semana; seg 09/11 na seguinte
    expect(rentDue(rent(20000, "week"), ["2026-11-02", "2026-11-06", "2026-11-09"])).toBe(40000);
  });
  it("semana ISO que vira o ano conta uma só", () => {
    // 31/12/2026 (qui) e 01/01/2027 (sex) são da mesma semana ISO
    expect(rentDue(rent(20000, "week"), ["2026-12-31", "2027-01-01"])).toBe(20000);
  });
  it("semana que cruza o mês: conta só no mês da quinta (ISO), nunca nos dois", () => {
    // seg 30/11 e qua 02/12: a quinta é 03/12, a semana é de dezembro
    const days = ["2026-11-30", "2026-12-02"];
    expect(rentDue(rent(20000, "week"), days, ["2026-11-01", "2026-12-01"])).toBe(0);
    expect(rentDue(rent(20000, "week"), days, ["2026-12-01", "2027-01-01"])).toBe(20000);
    // seg 26/10 a dom 01/11: a quinta é 29/10, a semana é de outubro mesmo com trabalho só no dia 01/11
    expect(rentDue(rent(20000, "week"), ["2026-11-01"], ["2026-11-01", "2026-12-01"])).toBe(0);
  });
  it("com o período, dia e mês só contam os dias dentro dele", () => {
    expect(rentDue(rent(5000, "day"), ["2026-11-30", "2026-12-02"], ["2026-12-01", "2027-01-01"])).toBe(5000);
    expect(rentDue(rent(80000, "month"), ["2026-11-30", "2026-12-02"], ["2026-12-01", "2027-01-01"])).toBe(80000);
  });
  it("por mês: valor x meses com trabalho", () => {
    expect(rentDue(rent(80000, "month"), ["2026-11-02", "2026-11-28"])).toBe(80000);
  });
  it("sem dia trabalhado ou sem aluguel: zero", () => {
    expect(rentDue(rent(80000, "month"), [])).toBe(0);
    expect(rentDue(t({ commissionPct: 40 }), ["2026-11-02"])).toBe(0);
  });
});

describe("validar o vínculo (validateTerms)", () => {
  it("funcionária: comissão e salário opcionais; limpa os campos dos outros vínculos", () => {
    const r = validateTerms(t({ commissionPct: 40, salaryCents: 150000, salonPct: 20, rentCents: 1, rentPeriod: "day" }));
    expect(r).toEqual({ ok: true, data: t({ commissionPct: 40, salaryCents: 150000 }) });
    expect(validateTerms(t({}))).toEqual({ ok: true, data: base });
  });
  it("parceira sem % do salão: VALIDATION no campo salonPct", () => {
    expect(validateTerms(t({ bond: "partner" }))).toEqual({ ok: false, code: "VALIDATION", field: "salonPct" });
  });
  it("aluguel sem valor ou sem período: VALIDATION", () => {
    expect(validateTerms(t({ bond: "rent", rentPeriod: "month" }))).toMatchObject({ ok: false, field: "rentCents" });
    expect(validateTerms(t({ bond: "rent", rentCents: 0, rentPeriod: "month" }))).toMatchObject({ ok: false, field: "rentCents" });
    expect(validateTerms(t({ bond: "rent", rentCents: 80000 }))).toMatchObject({ ok: false, field: "rentPeriod" });
    expect(validateTerms(t({ bond: "rent", rentCents: 80000, rentPeriod: "month" }))).toEqual({
      ok: true,
      data: t({ bond: "rent", rentCents: 80000, rentPeriod: "month", payoutTo: "professional" }),
    });
  });
  it("percentual fora de 0 a 100 ou dinheiro negativo: VALIDATION", () => {
    expect(validateTerms(t({ commissionPct: 101 }))).toMatchObject({ ok: false, field: "commissionPct" });
    expect(validateTerms(t({ commissionPct: -1 }))).toMatchObject({ ok: false, field: "commissionPct" });
    expect(validateTerms(t({ bond: "partner", salonPct: Number.NaN }))).toMatchObject({ ok: false, field: "salonPct" });
    expect(validateTerms(t({ salaryCents: -5 }))).toMatchObject({ ok: false, field: "salaryCents" });
    expect(validateTerms(t({ salaryCents: 10.5 }))).toMatchObject({ ok: false, field: "salaryCents" });
  });
  it("percentual com mais de 2 casas é arredondado a 2", () => {
    expect(validateTerms(t({ commissionPct: 33.333 }))).toMatchObject({ ok: true, data: { commissionPct: 33.33 } });
  });
  it("onde cai o dinheiro vem do vínculo, não do que o cliente manda", () => {
    expect(validateTerms(t({ bond: "rent", rentCents: 100, rentPeriod: "week", payoutTo: "salon" }))).toMatchObject({
      ok: true,
      data: { payoutTo: "professional" },
    });
    expect(validateTerms(t({ payoutTo: "professional" }))).toMatchObject({ ok: true, data: { payoutTo: "salon" } });
  });
  it("vínculo desconhecido: VALIDATION", () => {
    expect(validateTerms(t({ bond: "outro" as Terms["bond"] }))).toMatchObject({ ok: false, field: "bond" });
  });
});
