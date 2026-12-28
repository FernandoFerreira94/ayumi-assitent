// @vitest-environment node
// O simulador das conversas humanas não pode aprovar o que o worker não faria.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { ModelResponse } from "@/features/ai/haiku";
import { play, type HumanCase } from "../../scripts/agenda-humana";

const usage = { input_tokens: 10, output_tokens: 5 };
const says = (o: object): ModelResponse => ({ content: [{ type: "text", text: JSON.stringify(o) }], usage });
const books = (data: string, hora: string): ModelResponse => ({ content: [{ type: "tool_use", id: "t", name: "propor_agendamento", input: { servicos: [1], data, hora } }], usage });
const base: HumanCase = { nome: "x", grupo: "agendar", jeito: "", objetivo: "", abertura: ["oi"], final: "agendou", servico: 1, data: "2030-05-15", hora: "10:00" };
const script = (...answers: ModelResponse[]) => vi.fn(async () => answers.shift() ?? says({ kind: "silent" }));
const customer = (...lines: string[]) => async () => lines.shift() ?? null;

describe("simulador de conversas humanas", () => {
  it("só grava depois do sim à proposta", async () => {
    const yes = await play(base, { callModel: script(books("2030-05-15", "10:00")), customer: customer("sim") });
    expect(yes).toMatchObject({ ending: "agendou", asked: 1, calls: 1, problems: [] });
    const left = await play(base, { callModel: script(books("2030-05-15", "10:00")), customer: customer() });
    expect(left.ending).toBe("nada");
    expect(left.problems).toHaveLength(1);
  });

  it("horário ocupado, fim de semana e passado não viram proposta", async () => {
    for (const [d, h] of [["2030-05-15", "11:00"], ["2030-05-18", "10:00"], ["2030-05-13", "09:00"]] as const) {
      const r = await play(base, { callModel: script(books(d, h), says({ kind: "reply", text: "Tenho outro horário." })), customer: customer() });
      expect(r.asked).toBe(0);
    }
  });

  it("aponta dia errado, falha do modelo e limite de respostas", async () => {
    const wrong = await play(base, { callModel: script(books("2030-05-16", "10:00")), customer: customer("sim") });
    expect(wrong.problems).toEqual(["dia 2030-05-16, esperado 2030-05-15"]);
    const broken = await play(base, { callModel: script({ content: [{ type: "text", text: "oi" }], usage }), customer: customer() });
    expect(broken.failures).toBe(1);
    const chatty = await play(base, { callModel: vi.fn(async () => says({ kind: "reply", text: "Qual dia?" })), customer: async () => "hmm" });
    expect(chatty.problems[0]).toContain("limite");
  });

  it("todo caso da bateria está completo", () => {
    const cases = JSON.parse(readFileSync("tests/eval/agenda-ia-humana.json", "utf8")) as HumanCase[];
    expect(new Set(cases.map((c) => c.nome)).size).toBe(cases.length);
    for (const c of cases) {
      expect(c.abertura.length && c.jeito && c.objetivo, c.nome).toBeTruthy();
      for (const f of c.final.split("|")) expect(["agendou", "remarcou", "cancelou", "chamou", "silencio", "nada"], c.nome).toContain(f);
    }
  });
});
