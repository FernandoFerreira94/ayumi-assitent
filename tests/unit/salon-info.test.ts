import { describe, expect, it } from "vitest";
import type { Day } from "@/features/hours/slots";
import { hoursLines, mergeWeeks, today } from "@/features/public-booking/salon-info";

const d = (opens: string, closes: string): Day => ({ opens, closes });
const nine = d("09:00", "18:00");
/** Índice 0 = domingo, como no resto do app. */
const week = (days: Partial<Record<number, Day>>): Day[] => Array.from({ length: 7 }, (_, i) => days[i] ?? null);
const monSat = week({ 1: nine, 2: nine, 3: nine, 4: nine, 5: nine, 6: nine });

describe("hoursLines", () => {
  it("junta dias seguidos com o mesmo horário", () => {
    expect(hoursLines(monSat)).toEqual([{ days: "Seg a sáb", time: "09:00 às 18:00" }]);
  });

  it("horário diferente abre outra linha", () => {
    expect(hoursLines(week({ 1: nine, 2: nine, 3: nine, 4: nine, 5: nine, 6: d("09:00", "13:00") }))).toEqual([
      { days: "Seg a sex", time: "09:00 às 18:00" },
      { days: "Sáb", time: "09:00 às 13:00" },
    ]);
  });

  it("dias soltos ficam separados e o domingo vem por último", () => {
    expect(hoursLines(week({ 0: nine, 2: nine, 4: nine }))).toEqual([
      { days: "Ter", time: "09:00 às 18:00" },
      { days: "Qui", time: "09:00 às 18:00" },
      { days: "Dom", time: "09:00 às 18:00" },
    ]);
  });

  it("tudo fechado não tem linha", () => {
    expect(hoursLines(week({}))).toEqual([]);
  });
});

describe("mergeWeeks", () => {
  it("o salão abre na primeira e fecha na última; dia só de uma vale o dela", () => {
    const a = week({ 1: d("09:00", "17:00"), 2: nine });
    const b = week({ 1: d("10:00", "19:00"), 3: d("13:00", "20:00") });
    expect(mergeWeeks([a, b])).toEqual(week({ 1: d("09:00", "19:00"), 2: nine, 3: d("13:00", "20:00") }));
  });
});

describe("today", () => {
  // 2030-05-13 é segunda, 2030-05-12 é domingo
  it("antes de fechar diz até quando atende", () => {
    expect(today(monSat, new Date("2030-05-13T17:59:00-03:00")).openToday).toBe(true);
    expect(today(monSat, new Date("2030-05-13T17:59:00-03:00")).todayText).toBe("Atende hoje até 18:00");
  });

  it("depois de fechar ou em dia fechado não atende", () => {
    expect(today(monSat, new Date("2030-05-13T18:00:00-03:00")).todayText).toBe("Hoje não atende");
    expect(today(monSat, new Date("2030-05-12T10:00:00-03:00")).todayText).toBe("Hoje não atende");
  });
});
