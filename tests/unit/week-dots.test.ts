import { describe, expect, it } from "vitest";
import { dayDots } from "@/features/appointments/agenda-grid";
import type { ServiceColor } from "@/features/services/catalog";

const team = new Map<string, ServiceColor>([
  ["p1", "lav"],
  ["p2", "rosa"],
  ["p3", "verde"],
  ["p4", "azul"],
  ["p5", "mel"],
]);
const rows = (...ids: string[]) => ids.map((professionalId) => ({ professionalId }));

describe("bolinhas do dia por profissional", () => {
  it("uma por profissional com atendimento, na ordem da equipe e no máximo quatro", () => {
    expect(dayDots(rows("p5", "p4", "p2", "p3", "p1", "p2"), team)).toEqual(["lav", "rosa", "verde", "azul"]);
  });

  it("dia sem atendimento não tem bolinha", () => {
    expect(dayDots([], team)).toEqual([]);
  });
});
