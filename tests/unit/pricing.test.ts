import { describe, expect, it } from "vitest";
import {
  applyDiscount,
  bookingTotal,
  parseDiscount,
  parseExtraCents,
  sanitizeMoneyInput,
  splitTotal,
} from "@/features/appointments/pricing";

describe("desconto do agendamento", () => {
  it("aplica % e R$ sem passar do subtotal", () => {
    expect(applyDiscount(15000, null)).toEqual({ discountCents: 0, totalCents: 15000 });
    expect(applyDiscount(15000, { kind: "pct", value: 10 })).toEqual({ discountCents: 1500, totalCents: 13500 });
    expect(applyDiscount(9999, { kind: "pct", value: 15 })).toEqual({ discountCents: 1500, totalCents: 8499 });
    expect(applyDiscount(5000, { kind: "brl", value: 2000 })).toEqual({ discountCents: 2000, totalCents: 3000 });
    expect(applyDiscount(5000, { kind: "brl", value: 9000 })).toEqual({ discountCents: 5000, totalCents: 0 });
  });

  it("lê o que a pessoa digita", () => {
    expect(parseDiscount(null, "10")).toBeNull();
    expect(parseDiscount("pct", "")).toBeNull();
    expect(parseDiscount("pct", "10%")).toEqual({ kind: "pct", value: 10 });
    expect(parseDiscount("pct", "0")).toBe("invalid");
    expect(parseDiscount("pct", "101")).toBe("invalid");
    expect(parseDiscount("pct", "7,5")).toBe("invalid");
    expect(parseDiscount("brl", "15")).toEqual({ kind: "brl", value: 1500 });
    expect(parseDiscount("brl", "15,5")).toEqual({ kind: "brl", value: 1550 });
    expect(parseDiscount("brl", "R$ 1.015,50")).toEqual({ kind: "brl", value: 101550 });
    expect(parseDiscount("brl", "abc")).toBe("invalid");
    expect(parseDiscount("brl", "0")).toBe("invalid");
  });

  it("divide o total entre os serviços sem perder centavo", () => {
    const parts = [
      { name: "Escova", cents: 8000 },
      { name: "Hidratação", cents: 7000 },
    ];
    expect(splitTotal(15000, parts)).toEqual(parts);
    const off = splitTotal(13333, parts);
    expect(off.reduce((s, p) => s + p.cents, 0)).toBe(13333);
    expect(off[0]!.cents).toBeGreaterThan(off[1]!.cents);
    expect(splitTotal(100, [{ name: "A", cents: 0 }])).toEqual([{ name: "A", cents: 100 }]);
    expect(splitTotal(100, [])).toEqual([]);
  });
});

describe("extra do agendamento (prancha D1)", () => {
  it("só deixa dígitos e uma vírgula, com até 2 casas", () => {
    expect(sanitizeMoneyInput("20")).toBe("20");
    expect(sanitizeMoneyInput("abc")).toBe("");
    expect(sanitizeMoneyInput("2a0b")).toBe("20");
    expect(sanitizeMoneyInput("R$ 20,5")).toBe("20,5");
    expect(sanitizeMoneyInput("20,555")).toBe("20,55");
    expect(sanitizeMoneyInput("20,5,5")).toBe("20,55");
    expect(sanitizeMoneyInput(",5")).toBe("0,5");
    expect(sanitizeMoneyInput("20.5")).toBe("20,5");
    expect(sanitizeMoneyInput("-20")).toBe("20");
    expect(sanitizeMoneyInput("1234567")).toBe("12345");
  });

  it("vazio ou zero é sem extra", () => {
    expect(parseExtraCents("")).toBeNull();
    expect(parseExtraCents("0")).toBeNull();
    expect(parseExtraCents("0,00")).toBeNull();
    expect(parseExtraCents(",")).toBeNull();
    expect(parseExtraCents("20")).toBe(2000);
    expect(parseExtraCents("20,5")).toBe(2050);
    expect(parseExtraCents("0,05")).toBe(5);
    // Máscara de reais (milhar com ponto)
    expect(parseExtraCents("1.234,56")).toBe(123456);
    expect(parseExtraCents("99.999,99")).toBe(9999999);
    expect(parseExtraCents("20.5")).toBe(2050);
  });

  it("total = serviço + extra − desconto (o desconto é só sobre os serviços)", () => {
    expect(bookingTotal(8000, { kind: "brl", value: 1000 }, 2000)).toEqual({
      discountCents: 1000,
      extraCents: 2000,
      totalCents: 9000,
    });
    expect(bookingTotal(8000, { kind: "pct", value: 10 }, 2000).totalCents).toBe(9200);
    expect(bookingTotal(8000, null)).toEqual({ discountCents: 0, extraCents: 0, totalCents: 8000 });
    expect(bookingTotal(8000, { kind: "brl", value: 9000 }, 2000).totalCents).toBe(2000);
    expect(bookingTotal(8000, null, -500).totalCents).toBe(8000);
  });
});
