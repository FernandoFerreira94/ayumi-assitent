import { describe, expect, it } from "vitest";
import { seasonOn } from "@/components/brand/season";

describe("Bolha nas datas comemorativas (o dia e os 3 antes)", () => {
  it.each([
    ["2026-11-10", null],
    ["2026-12-01", null],
    ["2026-12-20", null],
    ["2026-12-21", "natal"],
    ["2026-12-22", "natal"],
    ["2026-12-25", "natal"],
    ["2026-12-26", null],
    ["2026-12-28", null],
    ["2026-12-29", "anonovo"],
    ["2027-01-01", "anonovo"],
    ["2027-01-02", null],
    ["2027-02-05", null], // Páscoa 28/03/2027: terça de carnaval 09/02
    ["2027-02-06", "carnaval"], // sábado
    ["2027-02-09", "carnaval"], // terça
    ["2027-02-10", null], // Quarta de Cinzas
    ["2027-03-04", null],
    ["2027-03-05", "mulher"],
    ["2027-03-08", "mulher"],
    ["2027-03-24", null],
    ["2027-03-25", "pascoa"],
    ["2027-03-28", "pascoa"],
    ["2027-05-05", null], // 2º domingo de maio de 2027 = 09/05
    ["2027-05-06", "maes"],
    ["2027-05-09", "maes"],
    ["2027-05-10", null],
    ["2027-06-09", "namorados"],
    ["2027-06-12", "namorados"],
    ["2027-06-13", null],
    ["2027-06-21", "junina"],
    ["2027-06-24", "junina"],
    ["2027-06-25", null],
    ["2027-10-09", "criancas"],
    ["2027-10-12", "criancas"],
    ["2027-10-28", "halloween"],
    ["2027-10-31", "halloween"],
    ["2027-11-01", null],
  ])("%s → %s", (date, season) => {
    expect(seasonOn(date)).toBe(season);
  });
  it("Carnaval junto do 8 de março: vale a data que chega primeiro", () => {
    // 2011: Páscoa 24/04, terça de carnaval 08/03
    expect(seasonOn("2011-03-05")).toBe("carnaval");
    expect(seasonOn("2011-03-08")).toBe("carnaval");
    // 2030: Páscoa 21/04, terça de carnaval 05/03; Dia da Mulher 08/03
    expect(seasonOn("2030-03-05")).toBe("carnaval");
    expect(seasonOn("2030-03-06")).toBe("mulher");
  });
});
