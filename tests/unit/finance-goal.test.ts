import { describe, expect, it } from "vitest";
import { goalProgress, parseGoal } from "@/features/finance/goal";

describe("goalProgress", () => {
  it("meta em andamento: ticket do mês, atendimentos que faltam com ceil", () => {
    expect(goalProgress({ goalCents: 500000, earnedCents: 324000, doneCount: 20, fallbackTicketCents: 0 })).toEqual({
      pct: 65,
      missingCents: 176000,
      visitsLeft: 11,
      reached: false,
    });
  });
  it("meta batida trava em 100 e não estima atendimentos", () => {
    expect(goalProgress({ goalCents: 500000, earnedCents: 600000, doneCount: 20, fallbackTicketCents: 100 })).toEqual({
      pct: 100,
      missingCents: 0,
      visitsLeft: null,
      reached: true,
    });
  });
  it("mês vazio e sem ticket de apoio: nunca divide por zero", () => {
    const r = goalProgress({ goalCents: 500000, earnedCents: 0, doneCount: 0, fallbackTicketCents: 0 });
    expect(r.visitsLeft).toBeNull();
    expect(r.pct).toBe(0);
  });
  it("menos de 5 atendimentos usa o ticket de apoio", () => {
    expect(goalProgress({ goalCents: 100000, earnedCents: 20000, doneCount: 2, fallbackTicketCents: 10000 }).visitsLeft).toBe(8);
  });
  it("quase lá não arredonda para 100", () => {
    const r = goalProgress({ goalCents: 100000, earnedCents: 99600, doneCount: 10, fallbackTicketCents: 0 });
    expect(r.pct).toBe(99);
    expect(r.reached).toBe(false);
  });
});

describe("parseGoal", () => {
  it("vazio remove, valor vira centavos, inválido é null", () => {
    expect(parseGoal("")).toBeUndefined();
    expect(parseGoal("5.000,00")).toBe(500000);
    expect(parseGoal("0,00")).toBeNull();
    expect(parseGoal("abc")).toBeNull();
    expect(parseGoal("1.000.000,00")).toBeNull(); // acima do limite da máscara
  });
});
