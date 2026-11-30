import { describe, expect, it } from "vitest";
import { endTime, firstConflict, isDuration, parseDurationField, stepDuration } from "@/features/appointments/duration";

const at = (hhmm: string) => new Date(`2026-12-02T${hhmm}:00-03:00`);

describe("duração ajustada no agendar (prancha D1)", () => {
  it("anda de 15 em 15 min, de 15 min a 8h", () => {
    expect(stepDuration(60, 1)).toBe(75);
    expect(stepDuration(60, -1)).toBe(45);
    expect(stepDuration(15, -1)).toBe(15);
    expect(stepDuration(480, 1)).toBe(480);
  });

  it("só grava múltiplo de 15 entre 15 min e 8h", () => {
    expect(isDuration(15)).toBe(true);
    expect(isDuration(480)).toBe(true);
    expect(isDuration(0)).toBe(false);
    expect(isDuration(495)).toBe(false);
    expect(isDuration(50)).toBe(false);
    expect(isDuration(7.5)).toBe(false);
  });

  it("lê o campo do formulário: vazio usa o catálogo", () => {
    expect(parseDurationField(null)).toBeNull();
    expect(parseDurationField("")).toBeNull();
    expect(parseDurationField("90")).toBe(90);
    expect(parseDurationField("10")).toBe("invalid");
    expect(parseDurationField("abc")).toBe("invalid");
    expect(parseDurationField("-15")).toBe("invalid");
    expect(parseDurationField("495")).toBe("invalid");
  });

  it("recalcula o término", () => {
    expect(endTime("14:00", 60)).toBe("15:00");
    expect(endTime("14:00", 90)).toBe("15:30");
    expect(endTime("14:00", 15)).toBe("14:15");
    expect(endTime("23:30", 60)).toBe("00:30");
  });

  it("conflito: atravessar o próximo horário conta; terminar quando ele começa, não", () => {
    const busy = [
      { startsAt: at("15:30"), endsAt: at("16:30"), label: "Marina, Escova" },
      { startsAt: at("17:00"), endsAt: at("18:00"), label: "Bloqueio" },
    ];
    expect(firstConflict(at("14:00"), at("15:00"), busy)).toBeNull();
    expect(firstConflict(at("14:00"), at("15:30"), busy)).toBeNull();
    expect(firstConflict(at("14:00"), at("15:45"), busy)?.label).toBe("Marina, Escova");
    // atravessa os dois: avisa o primeiro
    expect(firstConflict(at("14:00"), at("17:30"), [...busy].reverse())?.label).toBe("Marina, Escova");
    // horário antes do início não conta
    expect(firstConflict(at("16:30"), at("17:00"), busy)).toBeNull();
  });
});
