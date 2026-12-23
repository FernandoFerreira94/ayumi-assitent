import { describe, expect, it } from "vitest";
import { fitsAt, type Busy } from "@/features/hours/slots";
import { toInstant } from "@/lib/dates";

const DATE = "2030-05-14";
const day = { opens: "09:00", closes: "18:00", breakStart: "12:00", breakEnd: "13:00" };
const fits = (time: string, busy: Busy[] = []) => fitsAt({ date: DATE, day, time, durationMin: 60, busy });

describe("o atendimento cabe neste início?", () => {
  it("aceita início fora da grade de 30 min", () => {
    expect(fits("09:15")).toBe(true);
  });
  it("respeita a pausa do dia", () => {
    expect(fits("11:30")).toBe(false);
  });
  it("precisa caber no expediente", () => {
    expect(fits("08:30")).toBe(false);
    expect(fits("17:30")).toBe(false);
    expect(fits("17:00")).toBe(true);
  });
  it("não cruza horário ocupado", () => {
    expect(fits("09:15", [{ startsAt: toInstant(DATE, "10:00"), endsAt: toInstant(DATE, "11:00") }])).toBe(false);
  });
  it("dia fechado não cabe", () => {
    expect(fitsAt({ date: DATE, day: null, time: "10:00", durationMin: 60, busy: [] })).toBe(false);
  });
});
