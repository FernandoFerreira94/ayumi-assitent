import { describe, expect, it } from "vitest";
import {
  bankOf,
  BANKS,
  cleanMonth,
  fillHello,
  greetingFor,
  phraseProblem,
  recentLimit,
  type BankKey,
} from "@/features/owner-notices/phrases";
import { pickVariant } from "@/features/owner-notices/texts";

const keys = Object.keys(BANKS) as BankKey[];

describe("regras de cada frase", () => {
  it("diz o motivo da recusa", () => {
    expect(phraseProblem("opener", "Hoje tem 5 clientes")).toMatch(/número/);
    expect(phraseProblem("opener", "Bom dia — vamos lá")).toMatch(/travessão/);
    expect(phraseProblem("opener", "Ganhe R$ hoje")).toMatch(/dinheiro/);
    expect(phraseProblem("opener", "Mais lucro para você")).toMatch(/dinheiro/);
    expect(phraseProblem("opener", "Veja em bubbly.com.br")).toMatch(/link/);
    expect(phraseProblem("opener", "A Bolha te deseja sorte")).toMatch(/Bolha/);
    expect(phraseProblem("opener", "Oi, {nome}")).toMatch(/marcador/);
    expect(phraseProblem("hello.noite", "Boa noite, {nome}! Parabéns, {nome}.")).toMatch(/uma vez/);
    expect(phraseProblem("greeting", "Oi, {nome}! {salao}")).toMatch(/marcador/);
    expect(phraseProblem("hello.noite", "Bom dia, {nome}!")).toMatch(/Boa noite/);
    expect(phraseProblem("hello.manha", "Oi, {nome}!")).toMatch(/Bom dia/);
    expect(phraseProblem("greeting", "Feliz Natal!")).toMatch(/\{salao\}/);
    expect(phraseProblem("opener", "   ")).toMatch(/vazia/);
  });
  it("só existem Bom dia e Boa noite, cada um no seu horário", () => {
    for (const key of [...keys, "greeting"] as const)
      expect(phraseProblem(key, "Boa tarde! {salao}"), key).toMatch(/Boa tarde/);
    for (const key of ["hello.manha", "opener", "empty"] as const)
      expect(phraseProblem(key, "Bom dia e boa noite"), key).toMatch(/Boa noite/);
    expect(phraseProblem("hello.noite", "Boa noite! Ou bom dia")).toMatch(/Bom dia/);
    expect(phraseProblem("dayEndLate", "Bom dia para quem descansa")).toMatch(/Bom dia/);
    expect(phraseProblem("dayEnd", "Boa noite e bom descanso.")).toBeNull();
    expect(phraseProblem("empty", "Agenda livre hoje! Bom dia para postar seus trabalhos.")).toBeNull();
  });
  it("limita o tamanho: 110, ou 320 na mensagem à cliente", () => {
    expect(phraseProblem("opener", "a".repeat(111))).toMatch(/110/);
    expect(phraseProblem("greeting", `{salao}${"a".repeat(314)}`)).toMatch(/320/);
    expect(phraseProblem("greeting", `{salao}${"a".repeat(313)}`)).toBeNull();
  });
  it("aceita frase dentro das regras", () => {
    expect(phraseProblem("opener", "Que o dia seja leve.")).toBeNull();
    expect(phraseProblem("hello.manha", "Bom dia, {nome}!")).toBeNull();
  });
  it("todas as frases fixas passam nas próprias regras", () => {
    for (const key of keys) for (const t of bankOf(key, null)) expect(phraseProblem(key, t), t).toBeNull();
    for (const holiday of ["Natal", "Ano Novo", "Dia do Cliente", "Dia do Amigo"]) {
      const msg = greetingFor("2027-01-01", holiday, "{salao}", null);
      expect(phraseProblem("greeting", msg), msg).toBeNull();
    }
  });
});

describe("mês de frases", () => {
  it("lixo vira um mês vazio", () => {
    expect(cleanMonth("lixo", [])).toEqual({ banks: {}, greetings: {} });
    expect(cleanMonth({ banks: { opener: "x" }, greetings: [1] }, ["2027-01-01"])).toEqual({
      banks: {},
      greetings: {},
    });
  });
  it("descarta inválidas, repetidas, grupos e datas que não são do mês", () => {
    const raw = {
      banks: { opener: ["Uma.", " Uma. ", "Tem 2.", 7], outro: ["Duas."] },
      greetings: { "2027-01-01": ["Feliz ano! {salao}", "Sem assinatura"], "2027-02-01": ["Oi! {salao}"] },
    };
    expect(cleanMonth(raw, ["2027-01-01"])).toEqual({
      banks: { opener: ["Uma."] },
      greetings: { "2027-01-01": ["Feliz ano! {salao}"] },
    });
  });
  it("grupo abaixo do mínimo volta às fixas, o resto continua", () => {
    const m = { banks: { opener: ["Uma."], empty: ["A.", "B.", "C.", "D."] }, greetings: {} };
    expect(bankOf("opener", m)).toContain("Que o dia seja leve.");
    expect(bankOf("empty", m)).toEqual(["A.", "B.", "C.", "D."]);
  });
  it("histórico de um mês maior não quebra o sorteio", () => {
    expect(pickVariant(4, [11, 9, 7], () => 0)).toBe(0);
  });
  it("histórico acompanha o tamanho do banco", () => {
    expect(recentLimit(4)).toBe(3);
    expect(recentLimit(12)).toBe(6);
  });
});

describe("nome e assinatura", () => {
  it("sem nome não sobra vírgula", () => {
    expect(fillHello("Bom dia, {nome}!", null)).toBe("Bom dia!");
    expect(fillHello("Bom dia, {nome}!", "Yumi")).toBe("Bom dia, Yumi!");
  });
  it("mensagem da data: a do mês, senão a fixa, sempre com o estabelecimento", () => {
    const m = { banks: {}, greetings: { "2027-01-01": ["Feliz ano! {salao}"] } };
    expect(greetingFor("2027-01-01", "Ano Novo", "Studio Yumi", m)).toBe("Feliz ano! Studio Yumi");
    expect(greetingFor("2027-01-01", "Ano Novo", "Studio Yumi", null)).toContain("Studio Yumi");
  });
});
