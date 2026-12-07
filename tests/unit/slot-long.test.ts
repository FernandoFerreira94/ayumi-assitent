import { describe, expect, it } from "vitest";
import { slotLong } from "@/features/payments/slot-long";

// 03/12/2026 (quinta) 10:00 em São Paulo
const now = new Date("2026-12-03T13:00:00Z");

describe("slotLong", () => {
  it("dia da semana por extenso, sem -feira, com data e hora de São Paulo", () => {
    expect(slotLong(new Date("2026-12-05T17:00:00Z"), now)).toEqual({
      whenLong: "Sábado, 05/12 às 14:00",
      untilLabel: "sábado",
    });
    expect(slotLong(new Date("2026-12-04T17:00:00Z"), now).whenLong).toBe("Sexta, 04/12 às 14:00");
  });

  it("hoje, amanhã e mais de uma semana", () => {
    expect(slotLong(new Date("2026-12-03T20:00:00Z"), now).untilLabel).toBe("mais tarde");
    expect(slotLong(new Date("2026-12-04T12:00:00Z"), now).untilLabel).toBe("amanhã");
    expect(slotLong(new Date("2026-12-15T12:00:00Z"), now).untilLabel).toBe("dia 15/12");
  });

  it("vira o dia pelo fuso de São Paulo, não pelo UTC", () => {
    // 04/12 01:30 UTC = 03/12 22:30 em São Paulo: ainda é hoje
    expect(slotLong(new Date("2026-12-04T01:30:00Z"), now)).toEqual({
      whenLong: "Quinta, 03/12 às 22:30",
      untilLabel: "mais tarde",
    });
  });
});
