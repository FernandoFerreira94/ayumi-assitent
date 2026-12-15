import { describe, expect, it } from "vitest";
import { chipOf, openStatus, teamTotals } from "@/features/payroll/team-view";

// 2026-12-13 é domingo; 2026-12-18 é sexta
const HOJE = "2026-12-13";

describe("situação das linhas da aba Equipe", () => {
  it("vence hoje, já venceu, na semana, em aberto e a receber", () => {
    expect(openStatus("pay", HOJE, HOJE)).toBe("due_today");
    expect(openStatus("pay", "2026-12-11", HOJE)).toBe("due_today");
    expect(openStatus("pay", "2026-12-20", HOJE)).toBe("due_soon");
    expect(openStatus("pay", "2026-12-21", HOJE)).toBe("open");
    expect(openStatus("receive", HOJE, HOJE)).toBe("receive");
  });

  it("o selo diz quando vence", () => {
    const chip = (status: Parameters<typeof chipOf>[0]["status"], end: string) =>
      chipOf({ status, period: { start: "2026-12-01", end } }, HOJE).text;
    expect(chip("due_today", HOJE)).toBe("Vence hoje");
    expect(chip("due_today", "2026-12-11")).toBe("Venceu 11 dez");
    expect(chip("due_soon", "2026-12-18")).toBe("Vence sex.");
    expect(chip("open", "2026-12-31")).toBe("31 dez");
    expect(chip("closed_due", "2026-11-30")).toBe("A pagar");
    expect(chip("receive", "2026-12-18")).toBe("A receber");
  });

  it("o total soma só o que o salão paga; 'vencem esta semana' não conta o que está em aberto nem o a receber", () => {
    expect(
      teamTotals([
        { status: "due_today", direction: "pay", totalCents: 163000 },
        { status: "due_soon", direction: "pay", totalCents: 76000 },
        { status: "open", direction: "pay", totalCents: 50000 },
        { status: "closed_due", direction: "pay", totalCents: 100 },
        { status: "receive", direction: "receive", totalCents: 15000 },
      ]),
    ).toEqual({ totalPayCents: 289100, dueThisWeek: 3, openCount: 1 });
  });
});
