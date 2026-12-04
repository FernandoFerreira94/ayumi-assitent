import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/features/salon/export-csv";
import { formatCents } from "@/features/salon/export-demonstrativo";

describe("toCsv", () => {
  it("cabeçalho, BOM e escape de ; aspas e quebra de linha", () => {
    const csv = toCsv([
      { nome: 'Ana; "Bia"', telefone: "+5511999990000", obs: null },
      { nome: "Cris", telefone: "+5511888880000", obs: "linha1\nlinha2" },
    ]);
    expect(csv.startsWith("﻿nome;telefone;obs\r\n")).toBe(true);
    expect(csv).toContain('"Ana; ""Bia""";+5511999990000;');
    expect(csv).toContain('Cris;+5511888880000;"linha1\nlinha2"');
  });
  it("lista vazia vira só o BOM", () => {
    expect(toCsv([])).toBe("﻿");
  });
  it("lista vazia ainda traz o BOM e o cabeçalho", () => {
    expect(toCsv([], ["nome", "telefone", "email", "observacoes"])).toBe("﻿nome;telefone;email;observacoes");
  });
});

describe("csvCell: injeção de fórmula", () => {
  it("texto que começa com = + - @ tab ou CR ganha ' na frente", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell("\t=x")).toBe("'\t=x");
    expect(csvCell("\r=x")).toBe(`"'\r=x"`);
  });

  it("valores simples (negativo, R$, telefone) e números ficam intactos", () => {
    expect(csvCell("-12,50")).toBe("-12,50");
    expect(csvCell(formatCents(-1250))).toBe("-12,50");
    // o Intl põe espaço não separável entre "R$" e o número
    const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(-10);
    expect(reais).toContain("\u00a0");
    expect(csvCell(reais)).toBe(reais);
    expect(csvCell("-R$ 10,00")).toBe("-R$ 10,00");
    expect(csvCell("+55 11 91234-5678")).toBe("+55 11 91234-5678");
    expect(csvCell(-5)).toBe("-5");
  });
});
