import { describe, expect, it } from "vitest";
import {
  allLaunched,
  currentMonth,
  dueDate,
  dueLabel,
  lastDayOf,
  monthlyTotal,
  recurringInput,
} from "@/features/finance/recurring";
import { groupByCategory, type ExpenseRow } from "@/features/finance/expenses";

describe("despesas fixas: regras puras", () => {
  it("dia 31 cai no último dia de meses curtos, inclusive fevereiro bissexto", () => {
    expect(lastDayOf("2026-02")).toBe(28);
    expect(lastDayOf("2028-02")).toBe(29);
    expect(dueDate("2026-02", 31)).toBe("2026-02-28");
    expect(dueDate("2028-02", 30)).toBe("2028-02-29");
    expect(dueDate("2026-04", 31)).toBe("2026-04-30");
    expect(dueDate("2026-12", 31)).toBe("2026-12-31");
    expect(dueDate("2026-12", 5)).toBe("2026-12-05");
  });

  it("o mês vira à meia-noite de Brasília, não de UTC", () => {
    // 30/11 23:59 em Brasília = 01/12 02:59 UTC: ainda é novembro no estúdio
    expect(currentMonth(new Date("2026-12-01T02:59:00Z"))).toBe("2026-11");
    expect(currentMonth(new Date("2026-12-01T03:00:00Z"))).toBe("2026-12");
  });

  it("texto do vencimento avisa quando o dia pode não existir", () => {
    expect(dueLabel(5)).toBe("todo dia 5");
    expect(dueLabel(31)).toBe("todo dia 31 (ou o último)");
  });

  it("total mensal e 'lançadas' contam só as ativas", () => {
    const rows = [
      { status: "active" as const, amountCents: 1000, lastMonth: "2026-12-01" },
      { status: "paused" as const, amountCents: 500, lastMonth: null },
      { status: "ended" as const, amountCents: 700, lastMonth: "2026-10-01" },
    ];
    expect(monthlyTotal(rows)).toBe(1000);
    expect(allLaunched(rows, "2026-12")).toBe(true);
    expect(allLaunched(rows, "2027-01")).toBe(false);
    expect(allLaunched([], "2026-12")).toBe(false);
  });

  it("valida nome, valor e dia", () => {
    const ok = recurringInput.parse({ name: " Aluguel ", amount: "1.200,00", category: "aluguel", dueDay: "5" });
    expect(ok).toEqual({ name: "Aluguel", amount: 120000, category: "aluguel", dueDay: 5 });
    expect(recurringInput.safeParse({ name: "", amount: "10", category: "aluguel", dueDay: 5 }).success).toBe(false);
    expect(recurringInput.safeParse({ name: "x", amount: "10", category: "aluguel", dueDay: 32 }).success).toBe(false);
    expect(recurringInput.safeParse({ name: "x", amount: "0", category: "aluguel", dueDay: 1 }).success).toBe(false);
  });

  it("agrupa gastos por categoria, maior total primeiro", () => {
    const r = (category: string, amountCents: number): ExpenseRow => ({
      id: String(Math.random()),
      spentOn: "2026-12-01",
      amountCents,
      category,
      note: null,
      recurringId: null,
    });
    const g = groupByCategory([r("produtos", 100), r("aluguel", 1000), r("produtos", 50), r("luxo", 5)]);
    expect(g.map((x) => [x.category, x.cents, x.rows.length])).toEqual([
      ["aluguel", 1000, 1],
      ["produtos", 150, 2],
      ["outros", 5, 1],
    ]);
  });
});
