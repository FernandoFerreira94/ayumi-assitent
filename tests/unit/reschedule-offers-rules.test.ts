import { describe, expect, it } from "vitest";
import { offerText, pickOption, validateSlots } from "@/features/reschedule-offers/rules";

const now = new Date("2026-12-21T15:00:00Z");
const at = (iso: string) => new Date(iso);

describe("offerText", () => {
  it("lista os horários numerados com o dia da semana", () => {
    const slots = [at("2026-12-24T13:00:00Z"), at("2026-12-24T17:30:00Z"), at("2026-12-26T12:00:00Z")];
    expect(offerText("Gel", slots)).toBe(
      "Oi! Tenho estes horários para o seu Gel:\n1 - Qui 24/12 às 10:00\n2 - Qui 24/12 às 14:30\n3 - Sáb 26/12 às 09:00\n4 - Nenhum desses dá para mim\n\nResponda com o número do que fica melhor 😊",
    );
  });
});

describe("pickOption", () => {
  it.each([
    ["2", 3, 2],
    ["4", 3, "none"],
    ["nenhum", 3, "none"],
    ["Nenhum desses", 2, "none"],
    ["nenhum dá", 2, "none"],
    ["Nenhum desses dá para mim", 2, "none"],
    ["nenhum desses horários serve, pode ser sexta?", 2, null],
    [" 2 ", 3, 2],
    ["2.", 3, 2],
    ["1", 1, 1],
    ["2 ou 3", 3, null],
    ["5", 3, null],
    ["2", 1, "none"],
    ["0", 3, null],
    ["dois", 3, null],
    ["quero o 2", 3, null],
  ])("%j com %i opções", (text, count, want) => {
    expect(pickOption(text, count)).toBe(want);
  });
});

describe("validateSlots", () => {
  it("ordena e tira repetidos", () => {
    const a = at("2026-12-24T13:00:00Z");
    const b = at("2026-12-23T13:00:00Z");
    expect(validateSlots([a, b, new Date(a)], now)).toEqual([b, a]);
  });
  it("recusa vazio, mais de 4 e passado", () => {
    expect(validateSlots([], now)).toBe("EMPTY");
    const five = [1, 2, 3, 4, 5].map((d) => at(`2026-12-2${d + 1}T13:00:00Z`));
    expect(validateSlots(five, now)).toBe("TOO_MANY");
    expect(validateSlots([at("2026-12-21T14:00:00Z")], now)).toBe("PAST");
  });
});
