import { describe, expect, it } from "vitest";
import { lineTotal, owedCents } from "@/features/payroll/compute";

describe("lineTotal", () => {
  it("parceira: a parte dela, a pagar", () => {
    expect(lineTotal({ bond: "partner", shareCents: 142400, rentCents: 0, adjustCents: 0 })).toEqual({
      totalCents: 142400,
      direction: "pay",
    });
  });

  it("funcionária: a parte mais o ajuste (vale negativo)", () => {
    expect(lineTotal({ bond: "employee", shareCents: 171700, rentCents: 0, adjustCents: -10000 })).toEqual({
      totalCents: 161700,
      direction: "pay",
    });
  });

  it("aluguel: ela deve o aluguel, a receber", () => {
    expect(lineTotal({ bond: "rent", shareCents: 0, rentCents: 90000, adjustCents: 0 })).toEqual({
      totalCents: 90000,
      direction: "receive",
    });
  });

  it("ajuste que inverte o saldo inverte a direção, sem total negativo", () => {
    expect(lineTotal({ bond: "employee", shareCents: 5000, rentCents: 0, adjustCents: -8000 })).toEqual({
      totalCents: 3000,
      direction: "receive",
    });
    expect(lineTotal({ bond: "rent", shareCents: 0, rentCents: 90000, adjustCents: 100000 })).toEqual({
      totalCents: 10000,
      direction: "pay",
    });
  });

  it("aluguel ignora a parte dos serviços (os serviços são dela)", () => {
    expect(owedCents({ bond: "rent", shareCents: 500000, rentCents: 90000 })).toBe(-90000);
  });

  it("zero fica em 'pay' com total 0", () => {
    expect(lineTotal({ bond: "employee", shareCents: 0, rentCents: 0, adjustCents: 0 })).toEqual({
      totalCents: 0,
      direction: "pay",
    });
  });
});
