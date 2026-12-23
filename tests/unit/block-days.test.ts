import { describe, expect, it } from "vitest";
import { clipToDay, daysBetween, daysLabel, rangeText, returnDay, wholeDays } from "@/features/blocks/days";
import { daysBlockInput } from "@/features/blocks/schema";
import { DEFAULT_HOURS } from "@/features/hours/slots";
import { toInstant } from "@/lib/dates";

const at = (d: string, t = "00:00") => toInstant(d, t);

describe("bloqueio de dias", () => {
  it("reconhece dias inteiros, inclusive virando o ano", () => {
    expect(wholeDays({ startsAt: at("2026-12-28"), endsAt: at("2027-01-06") })).toEqual({
      from: "2026-12-28",
      to: "2027-01-05",
      days: 9,
    });
    expect(wholeDays({ startsAt: at("2027-01-05"), endsAt: at("2027-01-06") })).toEqual({
      from: "2027-01-05",
      to: "2027-01-05",
      days: 1,
    });
    expect(wholeDays({ startsAt: at("2027-01-05", "12:00"), endsAt: at("2027-01-05", "13:00") })).toBeNull();
    expect(wholeDays({ startsAt: at("2027-01-05"), endsAt: at("2027-01-06", "10:00") })).toBeNull();
    expect(wholeDays({ startsAt: at("2027-01-05"), endsAt: at("2027-01-05") })).toBeNull();
  });

  it("recorta no dia mostrado", () => {
    const b = { startsAt: at("2027-01-05", "20:00"), endsAt: at("2027-01-07", "10:00") };
    expect(clipToDay(b, "2027-01-05")).toEqual({ start: 1200, end: 1440 });
    expect(clipToDay(b, "2027-01-06")).toEqual({ start: 0, end: 1440 });
    expect(clipToDay(b, "2027-01-07")).toEqual({ start: 0, end: 600 });
  });

  it("conta os dias com as duas pontas", () => {
    expect(daysBetween("2027-01-05", "2027-01-05")).toBe(1);
    expect(daysBetween("2026-12-28", "2027-01-05")).toBe(9);
    expect(daysLabel(1)).toBe("1 dia");
    expect(daysLabel(10)).toBe("10 dias");
  });

  it("texto do período", () => {
    expect(rangeText("2027-01-05", "2027-01-14")).toBe("De ter, 05/01 a qui, 14/01. Volta na sex, 15/01.");
    expect(rangeText("2027-01-05", "2027-01-05")).toBe("Ter, 05/01. Volta na qua, 06/01.");
    expect(rangeText("2027-01-05", "2027-01-15")).toContain("Volta no sáb, 16/01.");
  });

  it("a volta pula dia fechado", () => {
    // DEFAULT_HOURS: domingo fechado
    expect(returnDay("2027-01-16", DEFAULT_HOURS)).toBe("2027-01-18");
    expect(returnDay("2027-01-16")).toBe("2027-01-17");
    expect(returnDay("2027-01-16", Array(7).fill(null))).toBe("2027-01-17");
  });

  it("limite de 90 dias e fim antes do começo", () => {
    expect(daysBlockInput.safeParse({ date: "2027-01-01", endDate: "2027-03-31" }).success).toBe(true); // 90
    expect(daysBlockInput.safeParse({ date: "2027-01-01", endDate: "2027-04-01" }).success).toBe(false); // 91
    expect(daysBlockInput.safeParse({ date: "2027-01-05", endDate: "2027-01-04" }).success).toBe(false);
    expect(daysBlockInput.parse({ date: "2027-01-05" })).toMatchObject({ endDate: "2027-01-05" });
  });
});
