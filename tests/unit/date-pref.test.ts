import { describe, expect, it } from "vitest";
import { datePhrase, formatDatePref, parseDatePref } from "@/features/messaging/date-pref";
import { parseDateAnswer } from "@/features/messaging/classify";

// Quinta-feira
const TODAY = "2026-12-03";

describe("parseDatePref (regra, sem IA)", () => {
  it.each([
    ["sábado 14h", { date: "2026-12-05", time: "14:00", period: null }],
    ["pode ser sexta às 15:30?", { date: "2026-12-04", time: "15:30", period: null }],
    ["amanhã de manhã", { date: "2026-12-04", time: null, period: "manha" }],
    ["dia 10", { date: "2026-12-10", time: null, period: null }],
    ["10/12 às 3", { date: "2026-12-10", time: "15:00", period: null }],
    ["quinta", { date: "2026-12-10", time: null, period: null }],
    ["só à tarde", { date: null, time: null, period: "tarde" }],
  ])("%s", (text, want) => {
    expect(parseDatePref(text, TODAY)).toEqual(want);
  });

  it("sem dia nem horário: null (aí a IA lê)", () => {
    expect(parseDatePref("vou ver com meu chefe e te falo", TODAY)).toBeNull();
    expect(parseDatePref("ok", TODAY)).toBeNull();
  });
});

describe("formatDatePref", () => {
  it("dia + horário e dia + período", () => {
    expect(formatDatePref({ date: "2026-12-05", time: "14:00", period: null })).toBe("sábado, 05/12, às 14:00");
    expect(formatDatePref({ date: "2026-12-04", time: null, period: "tarde" })).toBe("sexta, 04/12, à tarde");
    expect(formatDatePref({ date: null, time: "09:00", period: null })).toBe("às 09:00");
  });
});

describe("parseDateAnswer (saída do Haiku)", () => {
  it("aceita só dia válido de hoje a 60 dias, HH:MM e período conhecido", () => {
    expect(parseDateAnswer('{"date":"2026-12-05","time":"14:00","period":null}', TODAY)).toEqual({
      date: "2026-12-05",
      time: "14:00",
      period: null,
    });
    expect(parseDateAnswer('{"date":"2026-11-30","time":"25:00","period":"madrugada"}', TODAY)).toBeNull();
    expect(parseDateAnswer("não sei", TODAY)).toBeNull();
  });
});

describe("datePhrase", () => {
  it("acha o trecho do dia no texto original", () => {
    const t = "Pode ser quinta feira?";
    const r = datePhrase(t, "2026-12-21")!;
    expect(t.slice(r[0], r[1])).toBe("quinta feira");
  });
  it("junta dia e horário", () => {
    const t = "Pode ser sábado às 14h?";
    const r = datePhrase(t, "2026-12-21")!;
    expect(t.slice(r[0], r[1])).toBe("sábado às 14h");
  });
  it("texto sem data devolve null", () => {
    expect(datePhrase("Desculpa", "2026-12-21")).toBeNull();
  });
});
