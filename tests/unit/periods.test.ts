// @vitest-environment node
import { describe, expect, it } from "vitest";
import { groupByPeriod, weekSummary } from "@/features/hours/periods";
import type { Day } from "@/features/hours/slots";

describe("groupByPeriod", () => {
  it("separa manhã, tarde e noite pelas bordas 12:00 e 18:00", () => {
    expect(groupByPeriod(["09:00", "12:00", "18:30"])).toEqual([
      { period: "Manhã", times: ["09:00"] },
      { period: "Tarde", times: ["12:00"] },
      { period: "Noite", times: ["18:30"] },
    ]);
  });

  it("período sem horário não aparece", () => {
    expect(groupByPeriod(["13:00"])).toEqual([{ period: "Tarde", times: ["13:00"] }]);
    expect(groupByPeriod([])).toEqual([]);
  });
});

describe("weekSummary", () => {
  const open: Day = { opens: "09:00", closes: "18:00", breakStart: "12:00", breakEnd: "13:00" };

  it("dias seguidos com o mesmo horário viram 'Ter a Sáb, 9h às 18h · pausa 12h'", () => {
    expect(weekSummary([null, null, open, open, open, open, open])).toBe("Ter a Sáb, 9h às 18h · pausa 12h");
  });

  it("dias salteados são listados; minutos aparecem só quando existem", () => {
    const d: Day = { opens: "09:30", closes: "18:00" };
    expect(weekSummary([null, d, null, d, null, null, null])).toBe("Seg, Qua, 9h30 às 18h");
  });

  it("horários diferentes entre os dias: só os dias", () => {
    expect(weekSummary([null, open, { opens: "10:00", closes: "14:00" }, null, null, null, null])).toBe("Seg a Ter");
  });

  it("sem nenhum dia aberto", () => {
    expect(weekSummary(Array.from({ length: 7 }, () => null))).toBe("sem expediente");
  });
});
