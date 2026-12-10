import { describe, expect, it } from "vitest";
import {
  CountAboveStockError,
  countToMove,
  expenseTooBig,
  marginPct,
  monthSummary,
  resaleMarginPct,
  moveDraft,
  moveSign,
  productDraft,
  stockSheetKinds,
  stockLevel,
  stockState,
  suggestionsFor,
  valueInStock,
} from "@/features/products/rules";

describe("estoque", () => {
  it("nível é a soma das movimentações", () => {
    expect(stockLevel([{ qty: 10 }, { qty: -3 }])).toBe(7);
    expect(stockLevel([])).toBe(0);
  });

  it("estado considera mínimo, zero e negativo", () => {
    expect(stockState(2, 3)).toBe("low");
    expect(stockState(3, 3)).toBe("low");
    expect(stockState(4, 3)).toBe("ok");
    expect(stockState(0, 3)).toBe("out");
    expect(stockState(-1, null)).toBe("negative");
    expect(stockState(5, null)).toBe("ok");
  });

  it("contagem vira a diferença; igual não gera movimento", () => {
    expect(countToMove(9, 7)).toBe(-2);
    expect(countToMove(7, 9)).toBe(2);
    expect(countToMove(7, 7)).toBeNull();
  });

  it("Chegou mercadoria só soma; Tirar do estoque só tira", () => {
    expect(stockSheetKinds("in")).toEqual(["purchase"]);
    expect(stockSheetKinds("out")).toEqual(["internal_use", "loss", "count"]);
    for (const k of stockSheetKinds("out")) {
      if (k !== "count") expect(moveSign(k, 3)).toBeLessThan(0);
    }
    expect(moveSign("purchase", 3)).toBeGreaterThan(0);
  });

  it("contagem em Tirar do estoque não pode subir o estoque", () => {
    expect(countToMove(9, 7, { lowerOnly: true })).toBe(-2);
    expect(countToMove(7, 7, { lowerOnly: true })).toBeNull();
    expect(() => countToMove(7, 9, { lowerOnly: true })).toThrow(CountAboveStockError);
  });

  it("sinal do movimento segue o tipo", () => {
    expect(moveSign("purchase", 5)).toBe(5);
    expect(moveSign("return", 2)).toBe(2);
    expect(moveSign("sale", 1)).toBe(-1);
    expect(moveSign("internal_use", 2)).toBe(-2);
    expect(moveSign("loss", 3)).toBe(-3);
    expect(moveSign("count", -2)).toBe(-2);
  });
});

describe("margem", () => {
  it("é sobre o preço de venda, arredondada", () => {
    expect(marginPct(8900, 4100)).toBe(54);
  });

  it("sem preço ou custo não há margem", () => {
    expect(marginPct(8900, null)).toBeNull();
    expect(marginPct(null, 4100)).toBeNull();
    expect(marginPct(0, 4100)).toBeNull();
  });
});

describe("formulários", () => {
  it("movimento aceita quantidade inteira de 1 a 9999", () => {
    expect(moveDraft.safeParse({ qty: 5, asExpense: true }).success).toBe(true);
    expect(moveDraft.safeParse({ qty: 0, asExpense: false }).success).toBe(false);
    expect(moveDraft.safeParse({ qty: 10000, asExpense: false }).success).toBe(false);
    expect(moveDraft.safeParse({ qty: 1.5, asExpense: false }).success).toBe(false);
    expect(moveDraft.safeParse({ qty: 2, unitCost: "18,00", asExpense: true }).success).toBe(true);
  });

  it("despesa da compra fica abaixo do limite do Financeiro (R$ 99.999,99)", () => {
    expect(expenseTooBig(1, 9_999_999)).toBe(false);
    expect(expenseTooBig(9999, 1000)).toBe(false);
    expect(expenseTooBig(1, 10_000_000)).toBe(true);
    expect(expenseTooBig(2, 5_000_000)).toBe(true);
    // Passaria do int4 se fosse multiplicado no banco
    expect(expenseTooBig(9999, 9_999_999)).toBe(true);
  });

  it("produto de revenda exige preço; uso no salão não", () => {
    expect(productDraft.safeParse({ name: "Pomada", useKind: "sale", price: "45,00" }).success).toBe(true);
    expect(productDraft.safeParse({ name: "Pomada", useKind: "sale" }).success).toBe(false);
    expect(productDraft.safeParse({ name: "Removedor", useKind: "internal" }).success).toBe(true);
    expect(productDraft.safeParse({ name: "", useKind: "internal" }).success).toBe(false);
  });
});

describe("sugestões por segmento", () => {
  it("barbeiro recebe itens de barbearia", () => {
    const names = suggestionsFor(["barbeiro"]).map((s) => s.name);
    expect(names).toContain("Pomada modeladora");
    expect(names).toContain("Café");
  });

  it("vários segmentos não repetem nomes", () => {
    const names = suggestionsFor(["barbeiro", "cabeleireiro"]).map((s) => s.name);
    expect(names).toContain("Condicionador");
    expect(new Set(names).size).toBe(names.length);
  });

  it("segmento sem lista própria recebe o básico", () => {
    expect(suggestionsFor(["esteticista"]).map((s) => s.name)).toEqual(["Kit presente", "Hidratante", "Água"]);
    expect(suggestionsFor([]).map((s) => s.name)).toEqual(["Kit presente", "Hidratante", "Água"]);
  });
});

describe("valor em estoque", () => {
  it("soma estoque × custo, ignorando estoque zerado/negativo e custo não informado", () => {
    expect(
      valueInStock([
        { stock: 5, costCents: 1800 },
        { stock: 2, costCents: 1000 },
        { stock: 0, costCents: 5000 },
        { stock: -3, costCents: 5000 },
        { stock: 4, costCents: null },
      ]),
    ).toBe(11000);
    expect(valueInStock([])).toBe(0);
  });
});

describe("mercadoria do mês", () => {
  it("soma o que entrou, o usado no salão e as perdas, com barras por semana", () => {
    const s = monthSummary([
      { kind: "purchase", qty: 3, day: 2, unitCostCents: 240 },
      { kind: "purchase", qty: 5, day: 9, unitCostCents: 1800 },
      { kind: "purchase", qty: 2, day: 30, unitCostCents: null },
      { kind: "internal_use", qty: -2, day: 10, unitCostCents: 500 },
      // estorno de uma baixa de atendimento volta para o estoque
      { kind: "internal_use", qty: 1, day: 11, unitCostCents: 500 },
      { kind: "loss", qty: -1, day: 12, unitCostCents: 240 },
      { kind: "count", qty: -4, day: 12, unitCostCents: 240 },
    ]);
    expect(s.inCents).toBe(3 * 240 + 5 * 1800);
    expect(s.inQty).toBe(10);
    expect(s.purchases).toBe(3);
    expect(s.weeks).toEqual([720, 9000, 0, 0]);
    expect(s.usedCents).toBe(500);
    expect(s.lossCents).toBe(240);
  });

  it("mês sem movimento fica zerado", () => {
    expect(monthSummary([])).toEqual({
      inCents: 0,
      inQty: 0,
      purchases: 0,
      weeks: [0, 0, 0, 0],
      usedCents: 0,
      lossCents: 0,
    });
  });

  it("lucro na revenda é a média das margens de quem tem preço e custo", () => {
    expect(
      resaleMarginPct([
        { useKind: "sale", priceCents: 500, costCents: 240 },
        { useKind: "both", priceCents: 1000, costCents: 500 },
        { useKind: "internal", priceCents: null, costCents: 900 },
        { useKind: "sale", priceCents: 800, costCents: null },
      ]),
    ).toBe(51);
    expect(resaleMarginPct([{ useKind: "internal", priceCents: null, costCents: 100 }])).toBeNull();
  });
});
