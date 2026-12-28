// @vitest-environment node
import { slotsData } from "@/features/agenda-ia/tools";
import { describe, expect, it, vi } from "vitest";
import { runAgendaAgent, type AgentInput } from "@/features/agenda-ia/agent";
import type { AgendaTools } from "@/features/agenda-ia/tools";
import type { ModelRequest, ModelResponse } from "@/features/ai/haiku";

const usage = { input_tokens: 10, output_tokens: 5 };
const say = (v: unknown): ModelResponse => ({ content: [{ type: "text", text: typeof v === "string" ? v : JSON.stringify(v) }], usage });
const call = (name: string, input: unknown = {}): ModelResponse => ({ content: [{ type: "tool_use", id: `t-${Math.random()}`, name, input }], usage });
const input = (over: Partial<AgentInput> = {}): AgentInput => ({
  salon: { name: "Studio", address: null, hours: [], rules: "" },
  services: [{ name: "Corte", priceCents: 5000, durationMin: 30 }],
  upcoming: [],
  client: { firstName: "Ana", known: true },
  levels: { book: "auto", reschedule: "auto", cancel: "ask" },
  windowDays: 30,
  waitlistOn: true,
  pending: null,
  history: [],
  text: "quero marcar",
  ...over,
});
const tools = (): AgendaTools => ({
  slots: vi.fn(async () => ({ ok: true, data: ["sexta 15:00"] })),
  proposeBook: vi.fn(async () => ({ ok: true as const, proposal: { kind: "cancel" as const, appointmentId: "x", from: "y" } })),
  proposeMove: vi.fn(async () => ({ ok: false as const, reason: "ocupado" })),
  proposeCancel: vi.fn(async () => ({ ok: false as const, reason: "ocupado" })),
  waitlist: vi.fn(async () => ({ ok: true, data: "ok" })),
});
async function run(replies: ModelResponse[], over: Partial<AgentInput> = {}, t = tools()) {
  const sent: ModelRequest[] = [];
  const callModel = async (req: ModelRequest) => {
    sent.push(structuredClone(req));
    const next = replies.shift();
    if (!next) throw new Error("timeout");
    return next;
  };
  const res = await runAgendaAgent(input(over), { callModel, tools: t, now: () => new Date("2030-05-13T10:00:00-03:00") });
  return { ...res, sent, tools: t };
}

describe("agente da agenda", () => {
  it("serviço que não existe volta como erro ao modelo, sem proposta", async () => {
    const r = await run([call("propor_agendamento", { servicos: [7], data: "2030-05-15", hora: "10:00" }), say({ kind: "reply", text: "Qual serviço?" })]);
    expect(r.output).toEqual({ kind: "reply", text: "Qual serviço?" });
    expect(r.tools.proposeBook).not.toHaveBeenCalled();
    expect(JSON.stringify(r.sent[1]!.messages)).toContain("servico_invalido");
  });

  it("a quarta ferramenta não roda; JSON quebrado e tempo esgotado falham", async () => {
    const c = () => call("ver_horarios", { servicos: [1] });
    const r = await run([c(), c(), c(), c()]);
    expect(r.output.kind).toBe("failed");
    expect(r.tools.slots).toHaveBeenCalledTimes(3);
    expect((await run([say("{quebrado")])).output.kind).toBe("failed");
    expect((await run([])).output.kind).toBe("failed");
  });

  it("aceitar sem proposta é recusado; 'Não faz' chama a pessoa", async () => {
    const r = await run([call("aceitar_proposta"), say({ kind: "silent" })]);
    expect(r.output.kind).toBe("silent");
    expect((await run([call("aceitar_proposta")], { pending: "Posso confirmar?" })).output.kind).toBe("accept");
    const off = await run([call("propor_agendamento", { servicos: [1], data: "2030-05-15", hora: "10:00" })], {
      levels: { book: "off", reschedule: "auto", cancel: "ask" },
    });
    expect(off.output).toEqual({ kind: "handoff", reason: "nao_faz" });
  });

  it("o que vai ao modelo não tem id nem telefone", async () => {
    const r = await run([say({ kind: "silent" })], { upcoming: [{ label: "sexta às 15:00", services: "Corte" }] });
    const body = JSON.stringify(r.sent);
    expect(body).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(body).not.toMatch(/\+55\d{10}/);
    expect(r.run.costMicros).toBeGreaterThan(0);
  });

  it("obriga o modelo a decidir por ferramenta e aceita a resposta pela 'responder'", async () => {
    const r = await run([call("responder", { kind: "reply", text: "Temos quarta, sim." })]);
    expect(r.sent[0]!.toolChoice).toEqual({ type: "any" });
    expect(r.sent[0]!.tools.map((t) => t.name)).toContain("responder");
    expect(r.output).toEqual({ kind: "reply", text: "Temos quarta, sim." });
    expect((await run([call("responder", { kind: "reply", text: "Marquei para você!" })])).output.kind).toBe("failed");
  });

  it("não pergunta de novo a mesma proposta: devolve ao modelo para aceitar ou responder", async () => {
    const same = { kind: "cancel" as const, appointmentId: "x", from: "y" };
    const r = await run([call("propor_agendamento", { servicos: [1], data: "2030-05-15", hora: "10:00" }), call("aceitar_proposta")], {
      pending: "Posso confirmar?",
      pendingProposal: same,
    });
    expect(JSON.stringify(r.sent[1]!.messages)).toContain("ja_perguntada");
    expect(r.output.kind).toBe("accept");
  });

  it("motivo que não existe vira 'não sei' em vez de falha", async () => {
    const r = await run([call("responder", { kind: "handoff", reason: "desconto" })]);
    expect(r.output).toEqual({ kind: "handoff", reason: "nao_sei" });
  });

  it("depois de 3 consultas, só deixa responder", async () => {
    const c = () => call("ver_horarios", { servicos: [1] });
    const r = await run([c(), c(), c(), call("responder", { kind: "handoff", reason: "nao_sei" })]);
    expect(r.sent[3]!.toolChoice).toEqual({ type: "tool", name: "responder" });
    expect(r.output).toEqual({ kind: "handoff", reason: "nao_sei" });
  });

  it("manda os horários livres por dia, todos, com o dia da semana", () => {
    expect(slotsData([{ date: "2030-05-15", times: ["09:00", "16:00"] }, { date: "2030-05-16", times: [] }])).toEqual({
      horarios: ["quarta 15/05 (2030-05-15): 09:00 16:00"],
    });
    expect(slotsData([])).toBe("sem_horario");
  });

  it("diz ao modelo que dia é cada dia da semana que vem", async () => {
    const r = await run([say({ kind: "silent" })]);
    expect(r.sent[0]!.system[1]!.text).toContain("quarta 2030-05-15, quinta 2030-05-16");
  });

  it("com recuo, nem aceitar_proposta nem repetir a proposta gravam", async () => {
    const text = "não cancela ainda, deixa como tava";
    const a = await run([call("aceitar_proposta"), say({ kind: "reply", text: "Tudo bem, fica como está." })], { pending: "Posso confirmar?", text });
    expect(a.output.kind).toBe("reply");
    const same = { kind: "cancel" as const, appointmentId: "x", from: "y" };
    const t = { ...tools(), proposeCancel: vi.fn(async () => ({ ok: true as const, proposal: same })) };
    const b = await run([call("propor_cancelamento", { horario: 1 })], { pending: "Posso confirmar?", pendingProposal: same, upcoming: [{ label: "sexta às 15:00", services: "Corte" }], text }, t);
    expect(b.output.kind).toBe("proposal");
  });

  it("'vou verificar' não sai: volta ao modelo uma vez; repetiu, falha", async () => {
    const wait = () => call("responder", { kind: "reply", text: "Só um instante, vou verificar o horário das 16h." });
    const a = await run([wait(), call("responder", { kind: "reply", text: "Às 16h está livre." })]);
    expect(a.output).toEqual({ kind: "reply", text: "Às 16h está livre." });
    expect(JSON.stringify(a.sent[1]!.messages)).toContain("consulte_agora");
    expect((await run([wait(), wait()])).output.kind).toBe("failed");
  });
});
