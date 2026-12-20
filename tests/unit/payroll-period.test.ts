import { describe, expect, it } from "vitest";
import { isClosable, nextOpenPeriod, periodContaining, periodLabel } from "@/features/payroll/period";

describe("periodContaining", () => {
  it("semanal: segunda a domingo", () => {
    expect(periodContaining("2026-12-10", "weekly", null)).toEqual({ start: "2026-12-07", end: "2026-12-13" });
  });
  it("a cada 2 semanas: blocos de 14 dias a partir da âncora, também para trás", () => {
    expect(periodContaining("2026-12-16", "biweekly", "2026-12-01")).toEqual({ start: "2026-12-15", end: "2026-12-28" });
    expect(periodContaining("2026-11-20", "biweekly", "2026-12-01")).toEqual({ start: "2026-11-17", end: "2026-11-30" });
  });
  it("a cada 2 semanas sem âncora: começa na segunda da semana", () => {
    expect(periodContaining("2026-12-10", "biweekly", null)).toEqual({ start: "2026-12-07", end: "2026-12-20" });
  });
  it("quinzenal: 1-15 e 16-último", () => {
    expect(periodContaining("2026-12-15", "semimonthly", null)).toEqual({ start: "2026-12-01", end: "2026-12-15" });
    expect(periodContaining("2026-02-20", "semimonthly", null)).toEqual({ start: "2026-02-16", end: "2026-02-28" });
    expect(periodContaining("2028-02-20", "semimonthly", null).end).toBe("2028-02-29");
  });
  it("mensal: 1-último", () => {
    expect(periodContaining("2026-12-31", "monthly", null)).toEqual({ start: "2026-12-01", end: "2026-12-31" });
  });
});

describe("nextOpenPeriod", () => {
  it("começa no dia seguinte ao último fechado", () => {
    expect(nextOpenPeriod("2026-12-15", "2026-12-20", "monthly", null, null)).toEqual({ start: "2026-12-16", end: "2026-12-31" });
  });
  it("troca de regra: primeiro período pode ser mais curto, sem buraco nem sobreposição", () => {
    // fechou mensal até 10/12 (parcial), agora quinzenal: 11–15
    expect(nextOpenPeriod("2026-12-10", "2026-12-20", "semimonthly", null, null)).toEqual({ start: "2026-12-11", end: "2026-12-15" });
    // fechou até quarta, agora semanal: quinta a domingo
    expect(nextOpenPeriod("2026-12-09", "2026-12-20", "weekly", null, null)).toEqual({ start: "2026-12-10", end: "2026-12-13" });
  });
  it("sem fechamento anterior e sem atividade, usa o período de hoje", () => {
    expect(nextOpenPeriod(null, "2026-12-20", "semimonthly", null, null)).toEqual({ start: "2026-12-16", end: "2026-12-31" });
  });
  it("sem fechamento anterior, usa o período da primeira atividade", () => {
    expect(nextOpenPeriod(null, "2026-12-20", "monthly", null, "2026-11-10")).toEqual({ start: "2026-11-01", end: "2026-11-30" });
  });
  it("sem fechamento anterior, não volta mais que 62 dias de hoje", () => {
    // 20/12 - 62 dias = 19/10
    expect(nextOpenPeriod(null, "2026-12-20", "weekly", null, "2026-03-02")).toEqual({ start: "2026-10-19", end: "2026-10-25" });
  });
});

describe("isClosable", () => {
  it("só depois do fim do período", () => {
    const p = { start: "2026-12-01", end: "2026-12-15" };
    expect(isClosable(p, "2026-12-15")).toBe(false);
    expect(isClosable(p, "2026-12-16")).toBe(true);
  });
});

describe("periodLabel", () => {
  it("mesmo mês, meses diferentes e outro ano", () => {
    expect(periodLabel({ start: "2026-12-01", end: "2026-12-15" }, "2026-12-16")).toBe("1 a 15 dez");
    expect(periodLabel({ start: "2026-11-24", end: "2026-12-07" }, "2026-12-16")).toBe("24 nov a 7 dez");
    expect(periodLabel({ start: "2025-12-16", end: "2025-12-31" }, "2026-12-16")).toBe("16 a 31 dez 2025");
  });
});
