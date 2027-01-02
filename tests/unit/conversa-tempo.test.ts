import { describe, expect, it } from "vitest";
import { acharDia, acharHora, acharPeriodo, acharTurno } from "@/features/conversa/tempo";
import { acharTelefone, acharValor } from "@/features/conversa/valor";

const HOJE = "2027-01-02"; // sábado

describe("dia, hora e valor em português", () => {
  it.each([
    ["amanhã", "2027-01-03"],
    ["depois de amanhã", "2027-01-04"],
    ["ontem", "2027-01-01"],
    ["sexta", "2027-01-08"],
    ["sábado", "2027-01-02"],
    ["sábado que vem", "2027-01-09"],
    ["dia 15", "2027-01-15"],
    ["dia 1", "2027-02-01"],
    ["15/01", "2027-01-15"],
    ["15 de janeiro", "2027-01-15"],
    ["31/02", undefined],
    ["28/12", "2026-12-28"],
    ["nada aqui", undefined],
  ])("dia: %s", (t, d) => expect(acharDia(t, HOJE)).toBe(d));

  it.each([
    ["às 15h", "15:00"],
    ["15:00", "15:00"],
    ["15h30", "15:30"],
    ["3 da tarde", "15:00"],
    ["três e meia da tarde", "15:30"],
    ["às 3", "15:00"],
    ["às 9 e meia", "09:30"],
    ["9 da noite", "21:00"],
    ["meio dia", "12:00"],
    ["das 9", "09:00"],
    ["25h", undefined],
    ["R$ 15", undefined],
    ["amanhã", undefined],
  ])("hora: %s", (t, h) => expect(acharHora(t)).toBe(h));

  it("turno e período", () => {
    expect(acharTurno("amanhã de manhã")).toBe("manha");
    expect(acharTurno("amanhã")).toBeUndefined();
    expect(acharTurno("boa tarde, tem vaga?")).toBeUndefined();
    expect(acharPeriodo("essa semana")).toBe("semana");
    expect(acharPeriodo("este mês")).toBe("mes");
  });

  it.each([
    ["80", 8000],
    ["R$ 80", 8000],
    ["80 reais", 8000],
    ["R$ 1.250,90", 125090],
    ["1,5 mil", 150000],
    ["gastei 45,90 ontem às 15h", 4590],
    ["2 shampoos por 80 reais", 8000],
    ["12 99999 8888", undefined],
    ["às 15h", undefined],
    ["0", undefined],
  ])("valor: %s", (t, v) => expect(acharValor(t)).toBe(v));

  it("telefone", () => {
    expect(acharTelefone("Júlia (12) 98888-7777")).toBe("12988887777");
    expect(acharTelefone("às 14 dia 15")).toBeUndefined();
  });
});
