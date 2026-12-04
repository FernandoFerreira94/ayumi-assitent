import { describe, expect, it } from "vitest";
import { exportFilename, toCsv } from "@/features/management/csv";
import type { ManagementView, ProRow } from "@/features/management/load";

const BOM = "﻿";
const HEADER =
  "Profissional;Vínculo;Atendimentos;Ocupação (%);Faltas (%);Recebido (R$);Parte da profissional (R$);Acerto (R$);Situação";

const pro = (over: Partial<ProRow>): ProRow => ({
  professionalId: "bia",
  name: "Bia",
  color: "lav",
  bond: "partner",
  isOwner: false,
  appointments: 74,
  occupancyPct: 78,
  noShowPct: 4,
  receivedCents: 712000,
  shareCents: 284800,
  ticketCents: 9600,
  balanceCents: 284800,
  direction: "pay_professional",
  topServices: [],
  ...over,
});

const view = (pros: ProRow[]): ManagementView => ({
  period: { from: "2026-12-01", to: "2027-01-01", label: "dezembro" },
  seeMoney: true,
  commissionEnabled: true,
  totals: { toPayCents: 284800, occupancyPct: 70, appointments: 120, noShowPct: 5, newClients: 10 },
  pros,
  tip: null,
  heat: [],
});

const lines = (csv: string) => csv.slice(BOM.length).split("\r\n");

describe("toCsv (planilha da Gestão)", () => {
  const all = view([
    pro({}),
    pro({
      professionalId: "lu",
      name: "Lu",
      bond: "rent",
      appointments: 38,
      occupancyPct: 64,
      noShowPct: 0,
      receivedCents: 210050,
      shareCents: 210050,
      balanceCents: -90000,
      direction: "receive_from_professional",
    }),
    pro({
      professionalId: "dona",
      name: "Fernanda",
      bond: "employee",
      isOwner: true,
      appointments: 0,
      occupancyPct: null,
      noShowPct: null,
      receivedCents: 0,
      shareCents: null,
      ticketCents: null,
      balanceCents: null,
      direction: null,
    }),
  ]);

  it("sem seeMoney (dona com a comissão desligada): sem colunas de dinheiro, mesmo que um valor escape", () => {
    // valores preenchidos de propósito: a planilha não pode depender só do loader mandar null
    const csv = toCsv({ ...all, seeMoney: false });
    expect(lines(csv)).toEqual([
      "Profissional;Vínculo;Atendimentos;Ocupação (%);Faltas (%)",
      "Bia;Parceria;74;78;4",
      "Lu;Aluguel;38;64;0",
      "Fernanda;Responsável;0;;",
    ]);
  });

  it("começa com o BOM, separa com ; e traz o cabeçalho exato", () => {
    const csv = toCsv(all);
    expect(csv.startsWith(BOM)).toBe(true);
    expect(lines(csv)[0]).toBe(HEADER);
  });

  it("uma linha por profissional, dinheiro com vírgula decimal e situação do acerto", () => {
    expect(lines(toCsv(all)).slice(1)).toEqual([
      "Bia;Parceria;74;78;4;7120,00;2848,00;2848,00;a pagar",
      "Lu;Aluguel;38;64;0;2100,50;2100,50;900,00;a receber",
      // a dona: Responsável, sem expediente (ocupação e faltas vazias) e sem acerto
      "Fernanda;Responsável;0;;;0,00;;;",
    ]);
  });

  it("saldo zero: acerto 0,00 e situação vazia", () => {
    const csv = toCsv(view([pro({ balanceCents: 0, shareCents: 0 })]));
    expect(lines(csv)[1]).toBe("Bia;Parceria;74;78;4;7120,00;0,00;0,00;");
  });

  it("sem R$ (null) as colunas de dinheiro ficam vazias", () => {
    const csv = toCsv(
      view([pro({ receivedCents: null, shareCents: null, ticketCents: null, balanceCents: null, direction: null })]),
    );
    expect(lines(csv)[1]).toBe("Bia;Parceria;74;78;4;;;;");
  });

  it("filtro por profissional devolve só a linha dela; id desconhecido, só o cabeçalho", () => {
    expect(lines(toCsv(all, "lu"))).toEqual([HEADER, "Lu;Aluguel;38;64;0;2100,50;2100,50;900,00;a receber"]);
    expect(lines(toCsv(all, "nao-existe"))).toEqual([HEADER]);
  });

  it("nomes com ; ou aspas vão entre aspas, com as aspas dobradas", () => {
    const csv = toCsv(view([pro({ name: 'Bia; "a rainha"' })]));
    expect(lines(csv)[1]!.startsWith('"Bia; ""a rainha""";Parceria;')).toBe(true);
  });

  it("nome que parece fórmula sai com ' na frente (e entre aspas)", () => {
    const csv = toCsv(view([pro({ name: '=HYPERLINK("x")' })]));
    expect(lines(csv)[1]!.startsWith(`"'=HYPERLINK(""x"")";Parceria;`)).toBe(true);
  });
});

describe("exportFilename", () => {
  it("usa o mês do início do período (também nas datas escolhidas)", () => {
    expect(exportFilename({ from: "2026-12-01" })).toBe("gestao-2026-12.csv");
    expect(exportFilename({ from: "2026-11-20" })).toBe("gestao-2026-11.csv");
  });
});
