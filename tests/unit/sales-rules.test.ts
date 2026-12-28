import { describe, expect, it } from "vitest";
import { saleDraft, salePaymentStep, saleProfitCents, saleTotals, type SaleStatus } from "@/features/sales/rules";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("contas da venda", () => {
  it("soma produtos, desconto e serviço", () => {
    expect(saleTotals([{ qty: 2, unitCents: 4500, unitCostCents: 2200 }], 500, 6000)).toEqual({
      productsCents: 9000,
      discountCents: 500,
      serviceCents: 6000,
      totalCents: 14500,
    });
  });
  it("recusa desconto maior que os produtos e total zero", () => {
    const line = [{ qty: 1, unitCents: 1000, unitCostCents: null }];
    expect(() => saleTotals(line, 1001, 0)).toThrow("DISCOUNT_TOO_BIG");
    expect(() => saleTotals(line, 1000, 0)).toThrow("TOTAL_ZERO");
  });
  it("lucro desconta custo e taxa; sem custo conta zero", () => {
    expect(
      saleProfitCents({ productsCents: 9000, discountCents: 500, feeCents: 100 }, [
        { qty: 2, unitCents: 4500, unitCostCents: 2200 },
      ]),
    ).toBe(4000);
    expect(
      saleProfitCents({ productsCents: 1000, discountCents: 0, feeCents: 0 }, [
        { qty: 1, unitCents: 1000, unitCostCents: null },
      ]),
    ).toBe(1000);
  });
  it("decide o que fazer com o pagamento", () => {
    const paidAt = new Date();
    const step = (status: SaleStatus, paid: Date | null, pid: string | null) =>
      salePaymentStep({ status, paidAt: paid, paymentId: pid }, "P1");
    expect(step("awaiting", null, null)).toBe("settle");
    expect(step("awaiting", null, "P1")).toBe("settle");
    expect(step("paid", paidAt, "P1")).toBe("duplicate");
    expect(step("paid", paidAt, "P2")).toBe("double");
    expect(step("cancelled", null, "P1")).toBe("review");
    expect(step("expired", null, "P1")).toBe("review");
    expect(step("cancelled", paidAt, "P1")).toBe("duplicate");
    expect(step("review", null, "P1")).toBe("duplicate");
    expect(step("refunded", paidAt, "P1")).toBe("duplicate");
  });
});

describe("rascunho da venda", () => {
  const base = {
    requestKey: id(1),
    items: [{ productId: id(2), qty: 1 }],
    discountCents: 0,
    clientId: null,
    appointmentId: null,
    chargeService: false,
    method: "dinheiro",
    expectedTotalCents: 4500,
  };
  const ok = (over: object) => saleDraft.safeParse({ ...base, ...over }).success;
  it("aceita avulsa e lista vazia só com serviço", () => {
    expect(ok({})).toBe(true);
    expect(ok({ items: [], chargeService: true, appointmentId: id(3) })).toBe(true);
  });
  it("recusa entradas inválidas", () => {
    expect(ok({ items: [] })).toBe(false);
    expect(ok({ items: Array.from({ length: 31 }, (_, i) => ({ productId: id(i + 10), qty: 1 })) })).toBe(false);
    expect(ok({ items: [base.items[0], base.items[0]] })).toBe(false);
    expect(ok({ items: [{ productId: id(2), qty: 0 }] })).toBe(false);
    expect(ok({ items: [{ productId: id(2), qty: 1000 }] })).toBe(false);
    expect(ok({ discountCents: -1 })).toBe(false);
    expect(ok({ requestKey: "x" })).toBe(false);
    expect(ok({ chargeService: true })).toBe(false);
  });
});
