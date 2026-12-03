import { describe, expect, it } from "vitest";
import {
  buildDespesasDemonstrativo,
  demonstrativoPeriod,
  formatCents,
  formatDayBr,
  formatExportPhone,
  segmentLabels,
} from "@/features/salon/export-demonstrativo";

const bom = "\uFEFF";

function linesOf(input: Parameters<typeof buildDespesasDemonstrativo>[0]): string[] {
  const csv = buildDespesasDemonstrativo(input);
  expect(csv.startsWith(bom)).toBe(true);
  return csv.slice(bom.length).split("\r\n");
}

const emptyInput = {
  studio: "",
  ownerName: null,
  businessPhone: null,
  segments: [] as string[],
  now: new Date("2026-11-29T18:00:00-03:00"),
  doneStartsAt: [] as Date[],
  expenses: [] as { spentOn: string; amountCents: number; category: string; note: string | null }[],
  receitaCents: 0,
};

describe("formatCents / formatDayBr / período", () => {
  it("formata centavos com vírgula e ponto de milhar, sem R$", () => {
    expect(formatCents(0)).toBe("0,00");
    expect(formatCents(15000)).toBe("150,00");
    expect(formatCents(485000)).toBe("4.850,00");
    expect(formatCents(-132000)).toBe("-1.320,00");
  });
  it("converte YYYY-MM-DD em dd/mm/aaaa", () => {
    expect(formatDayBr("2026-11-03")).toBe("03/11/2026");
  });
  it("período vai da menor à maior data e fica '-' se não houver nenhuma", () => {
    expect(demonstrativoPeriod([])).toBe("-");
    expect(demonstrativoPeriod(["2026-11-10", "2026-11-03", "2026-11-10"])).toBe("03/11/2026 a 10/11/2026");
    expect(demonstrativoPeriod(["2026-11-03"])).toBe("03/11/2026 a 03/11/2026");
  });
});

describe("telefone e segmentos", () => {
  it("formata E.164 brasileiro e deixa vazio ou desconhecido como está", () => {
    expect(formatExportPhone(null)).toBe("");
    expect(formatExportPhone("")).toBe("");
    expect(formatExportPhone("+5512999990000")).toBe("(12) 99999-0000");
    expect(formatExportPhone("+551234567890")).toBe("(12) 3456-7890");
    expect(formatExportPhone("+14155552671")).toBe("+14155552671");
  });
  it("junta os rótulos dos segmentos na ordem salva", () => {
    expect(segmentLabels([])).toBe("");
    expect(segmentLabels(["nail_designer", "lash_designer"])).toBe(
      "Nail designer (manicure e pedicure), Lash designer (extensão de cílios)",
    );
    expect(segmentLabels(["outro"])).toBe("Outro");
    expect(segmentLabels(["desconhecido"])).toBe("desconhecido");
  });
});

describe("buildDespesasDemonstrativo", () => {
  it("monta cabeçalho, resumo e tabela no layout da opção A", () => {
    const lines = linesOf({
      studio: "Studio Exemplo",
      ownerName: "Maria Exemplo",
      businessPhone: "+5512999990000",
      segments: ["nail_designer", "lash_designer"],
      now: new Date("2026-11-29T18:00:00-03:00"),
      doneStartsAt: [new Date("2026-11-02T15:00:00-03:00"), new Date("2026-11-30T12:00:00-03:00")],
      expenses: [
        { spentOn: "2026-11-03", amountCents: 45000, category: "aluguel", note: "Sala novembro" },
        { spentOn: "2026-11-10", amountCents: 87000, category: "produtos", note: "Esmaltes e gel" },
      ],
      receitaCents: 485000,
    });
    expect(lines).toEqual([
      "Bubbly · Demonstrativo de despesas e lucro;;;",
      "Estabelecimento;Studio Exemplo;;",
      "Responsável;Maria Exemplo;;",
      "Telefone;(12) 99999-0000;;",
      "Segmentos;Nail designer (manicure e pedicure), Lash designer (extensão de cílios);;",
      "Período;02/11/2026 a 30/11/2026;;",
      "Gerado em;29/11/2026;;",
      ";;;",
      "RESUMO;;;",
      "Receita (atendimentos concluídos);4.850,00;;",
      "Despesas;1.320,00;;",
      "Lucro;3.530,00;;",
      ";;;",
      "DESPESAS;;;",
      "data;valor;categoria;nota",
      "03/11/2026;450,00;Aluguel;Sala novembro",
      "10/11/2026;870,00;Produtos;Esmaltes e gel",
    ]);
  });

  it("perfil vazio e sem lançamentos: resumo 0,00, período '-' e só o cabeçalho da tabela", () => {
    const lines = linesOf(emptyInput);
    expect(lines).toEqual([
      "Bubbly · Demonstrativo de despesas e lucro;;;",
      "Estabelecimento;;;",
      "Responsável;;;",
      "Telefone;;;",
      "Segmentos;;;",
      "Período;-;;",
      "Gerado em;29/11/2026;;",
      ";;;",
      "RESUMO;;;",
      "Receita (atendimentos concluídos);0,00;;",
      "Despesas;0,00;;",
      "Lucro;0,00;;",
      ";;;",
      "DESPESAS;;;",
      "data;valor;categoria;nota",
    ]);
  });

  it("Gerado em e o período dos atendimentos usam o dia em America/Sao_Paulo", () => {
    // 30/11 02:00 UTC ainda é 29/11 no estúdio; um done às 02:00 UTC cai no dia 29.
    const lines = linesOf({
      ...emptyInput,
      now: new Date("2026-11-30T02:00:00Z"),
      doneStartsAt: [new Date("2026-11-30T02:00:00Z")],
      receitaCents: 100,
    });
    expect(lines).toContain("Gerado em;29/11/2026;;");
    expect(lines).toContain("Período;29/11/2026 a 29/11/2026;;");
    expect(lines).toContain("Receita (atendimentos concluídos);1,00;;");
  });

  it("escapa nome e nota com ; aspas e quebra de linha, como o toCsv", () => {
    const lines = linesOf({
      ...emptyInput,
      studio: 'Studio; "Bia"',
      expenses: [{ spentOn: "2026-11-03", amountCents: 100, category: "outros", note: 'a; "b"\nlinha2' }],
    });
    expect(lines).toContain('Estabelecimento;"Studio; ""Bia""";;');
    expect(lines).toContain('03/11/2026;1,00;Outros;"a; ""b""\nlinha2"');
  });

  it("lucro negativo quando as despesas passam da receita", () => {
    const lines = linesOf({
      ...emptyInput,
      receitaCents: 10000,
      expenses: [{ spentOn: "2026-11-01", amountCents: 25000, category: "aluguel", note: null }],
    });
    expect(lines).toContain("Receita (atendimentos concluídos);100,00;;");
    expect(lines).toContain("Despesas;250,00;;");
    expect(lines).toContain("Lucro;-150,00;;");
  });
});
