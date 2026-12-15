import { describe, expect, it } from "vitest";
import { rentForClosing } from "@/features/payroll/rent";
import { DEFAULT_TERMS, type Terms } from "@/features/team/terms";

const rent = (rentPeriod: "day" | "week" | "month", rentCents: number): Terms => ({
  ...DEFAULT_TERMS,
  bond: "rent",
  rentCents,
  rentPeriod,
});

describe("rentForClosing", () => {
  it("mensal: cobra no período que contém o último dia do mês, com ao menos um dia trabalhado", () => {
    const t = rent("month", 90000);
    expect(rentForClosing(t, { start: "2026-12-01", end: "2026-12-15" }, ["2026-12-03"])).toBe(0);
    expect(rentForClosing(t, { start: "2026-12-16", end: "2026-12-31" }, ["2026-12-03"])).toBe(90000);
    expect(rentForClosing(t, { start: "2026-12-16", end: "2026-12-31" }, [])).toBe(0);
  });
  it("semanal: cobra no período que contém o domingo da semana trabalhada", () => {
    expect(rentForClosing(rent("week", 20000), { start: "2026-12-01", end: "2026-12-15" }, ["2026-12-09"])).toBe(20000);
  });
  it("semanal: domingo fora do período não cobra aqui; sem dia trabalhado não cobra; dois domingos cobram duas vezes", () => {
    const t = rent("week", 20000);
    // semana 14–20/12 tem domingo 20, fora de 1–15
    expect(rentForClosing(t, { start: "2026-12-01", end: "2026-12-15" }, ["2026-12-15"])).toBe(0);
    expect(rentForClosing(t, { start: "2026-12-01", end: "2026-12-15" }, [])).toBe(0);
    // 1–15 contém domingos 6 e 13
    expect(rentForClosing(t, { start: "2026-12-01", end: "2026-12-15" }, ["2026-12-02", "2026-12-10"])).toBe(40000);
  });
  it("diário: dias distintos trabalhados dentro do período", () => {
    expect(
      rentForClosing(rent("day", 5000), { start: "2026-12-01", end: "2026-12-15" }, ["2026-12-02", "2026-12-02", "2026-12-20"]),
    ).toBe(5000);
  });
  it("sem aluguel, zero", () => {
    expect(rentForClosing(DEFAULT_TERMS, { start: "2026-12-01", end: "2026-12-31" }, ["2026-12-02"])).toBe(0);
  });
});
