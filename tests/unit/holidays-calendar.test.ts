import { describe, expect, it } from "vitest";
import { daysOffBetween } from "@/features/holidays/calendar";

const names = (d: string, uf?: string, c?: string) => daysOffBetween(d, d, uf, c).map((h) => h.name);

describe("daysOffBetween", () => {
  it("nacionais, inclusive Sexta-feira Santa", () => {
    expect(names("2027-01-01")).toEqual(["Ano Novo"]);
    expect(names("2027-03-26")).toEqual(["Sexta-feira Santa"]);
  });
  it("estaduais só na UF", () => {
    expect(names("2027-07-09", "SP")).toHaveLength(1);
    expect(names("2027-07-09", "MG")).toEqual([]);
  });
  it("municipais, sem depender de acento ou caixa", () => {
    expect(names("2027-07-27", "SP", "São José dos Campos")).toHaveLength(1);
    expect(names("2027-07-27", "sp", " sao jose dos campos ")).toHaveLength(1);
    expect(names("2027-04-14", "SP", "Caçapava")).toEqual(["Feriado municipal"]);
  });
  it("facultativo só onde é feriado", () => {
    expect(names("2027-05-27", "SP", "São Paulo")).toEqual(["Corpus Christi"]);
    expect(names("2027-05-27")).toEqual([]);
    expect(names("2027-02-09", "RJ")).toHaveLength(1);
    expect(names("2027-02-09", "SP", "São Paulo")).toEqual([]);
  });
  it("comemorativa não é folga e cidade desconhecida não inventa", () => {
    expect(names("2027-06-12")).toEqual([]);
    const all = daysOffBetween("2027-01-01", "2027-12-31", "SP", "Cidade Que Não Existe");
    expect(all.every((h) => h.scope !== "municipal")).toBe(true);
  });
});
