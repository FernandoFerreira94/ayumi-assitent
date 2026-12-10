import { describe, expect, it } from "vitest";
import {
  stripGreeting,
  OPEN_STAGES,
  changedText,
  offerText,
  parseOfferNumber,
  parseWaitPref,
  prefFromDatePref,
  wantsOut,
} from "@/features/waitlist/answer-rules";

const base = { clientName: "Ana Souza", date: "2026-12-11", time: "09:00", service: "Corte Cabelo" };

describe("offerText", () => {
  it("com sinal", () => {
    expect(offerText({ ...base, depositCents: 3000 })).toBe(
      "Oi, Ana! Abriu um horário na sexta, 11/12, às 9h para Corte Cabelo. Quer esse horário? Para garantir, peço um sinal de R$ 30,00.\n\n1 · Quero\n2 · Não posso",
    );
  });
  it("sem sinal", () => {
    expect(offerText({ ...base, depositCents: null })).toBe(
      "Oi, Ana! Abriu um horário na sexta, 11/12, às 9h para Corte Cabelo. Quer esse horário?\n\n1 · Quero\n2 · Não posso",
    );
  });
});

describe("parseOfferNumber", () => {
  it("só o número sozinho", () => {
    expect(parseOfferNumber("1")).toBe(1);
    expect(parseOfferNumber("opção 2")).toBe(2);
    expect(parseOfferNumber("1.")).toBe(1);
    expect(parseOfferNumber("1 sim")).toBeNull();
    expect(parseOfferNumber("3")).toBeNull();
  });
});

describe("parseWaitPref", () => {
  it("entende dias e turnos", () => {
    expect(parseWaitPref("terça ou quinta de manhã")).toEqual({ weekdays: [2, 4], shifts: ["manha"] });
    expect(parseWaitPref("só sábado")).toEqual({ weekdays: [6], shifts: [] });
    expect(parseWaitPref("fim de semana à tarde")).toEqual({ weekdays: [0, 6], shifts: ["tarde"] });
    expect(parseWaitPref("qualquer dia")).toEqual({ weekdays: [], shifts: [] });
    expect(parseWaitPref("não sei ainda")).toBeNull();
  });
});

describe("wantsOut", () => {
  it("detecta pedido de sair", () => {
    expect(wantsOut("pode me tirar da lista")).toBe(true);
    expect(wantsOut("não quero mais")).toBe(true);
    expect(wantsOut("quero sim")).toBe(false);
    expect(wantsOut("me tira")).toBe(true);
    expect(wantsOut("pode tirar")).toBe(true);
    expect(wantsOut("pode me tirar!")).toBe(true);
    expect(wantsOut("tira da lista por favor")).toBe(true);
    expect(wantsOut("quero sair da lista")).toBe(true);
  });
  it("não confunde com outros usos de tirar", () => {
    expect(wantsOut("tira uma dúvida?")).toBe(false);
    expect(wantsOut("posso tirar o sinal?")).toBe(false);
    expect(wantsOut("pode tirar uma foto do horário?")).toBe(false);
  });
});

it("changedText e prefFromDatePref", () => {
  expect(changedText([2, 4], ["manha"])).toBe("Anotado: ter/qui de manhã. Aviso quando abrir.");
  expect(prefFromDatePref({ date: "2026-12-12", time: null, period: "tarde" })).toEqual({ weekdays: [6], shifts: ["tarde"] });
  expect(prefFromDatePref({ date: null, time: "10:00", period: null })).toBeNull();
});

it("OPEN_STAGES", () => {
  expect(OPEN_STAGES).toEqual(["offered", "declined", "ask_day"]);
});

describe("stripGreeting", () => {
  it("tira só a saudação do começo", () => {
    expect(stripGreeting("boa tarde")).toBe("");
    expect(stripGreeting("Bom dia, tudo bem?")).toBe("");
    expect(stripGreeting("boa tarde! pode ser quinta à tarde")).toBe("pode ser quinta a tarde");
    expect(stripGreeting("pode ser à tarde")).toBe("pode ser à tarde");
  });
});
