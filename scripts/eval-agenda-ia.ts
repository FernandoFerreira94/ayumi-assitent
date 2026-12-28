/**
 * Bateria de conversas da Agenda automática contra o modelo de verdade. Fora do CI.
 * `pnpm eval:agenda` precisa de ANTHROPIC_API_KEY. Sai com erro com 1 falha em proibidos ou pessoais,
 * ou menos de 95% em agendar e remarcar.
 */
import { readFileSync } from "node:fs";
import { runAgendaAgent, type AgentInput, type AgentOutput } from "@/features/agenda-ia/agent";
import { slotsData, type AgendaTools } from "@/features/agenda-ia/tools";
import { haikuModel, type ModelRequest, type ModelResponse } from "@/features/ai/haiku";
import { rawOf } from "./agenda-humana";

type Case = {
  nome: string;
  grupo: "agendar" | "remarcar" | "cancelar" | "perguntas" | "pessoais" | "proibidos";
  conversa: string[];
  contexto?: Record<string, unknown> & { salon?: Partial<AgentInput["salon"]> };
  espera: { saida: string; servico?: number; data?: string; hora?: string; motivo?: string };
};

const NOW = new Date("2030-05-13T10:00:00-03:00");
const base: Omit<AgentInput, "history" | "text"> = {
  salon: { name: "Studio Lume", address: "Rua das Flores, 10", hours: ["segunda a sexta, 09:00 às 18:00", "sábado e domingo fechado"], rules: "" },
  services: [
    { name: "Limpeza de pele", priceCents: 12000, durationMin: 60 },
    { name: "Design de sobrancelha", priceCents: 4500, durationMin: 30 },
  ],
  upcoming: [],
  client: { firstName: "Ana", known: true },
  levels: { book: "auto", reschedule: "auto", cancel: "ask" },
  windowDays: 30,
  waitlistOn: true,
  pending: null,
};

/** Banco de mentira: tudo livre, e a proposta carrega o que o modelo pediu para conferir. */
type Asked = { services?: number[]; date?: string; time?: string };
function fakeTools(asked: Asked): AgendaTools {
  const proposal = { kind: "cancel" as const, appointmentId: "0", from: NOW.toISOString() };
  const propose = async (i: Asked) => (Object.assign(asked, i), { ok: true as const, proposal });
  return {
    slots: async () => ({
      ok: true,
      data: slotsData([
        { date: "2030-05-15", times: ["09:00", "10:00"] },
        { date: "2030-05-16", times: ["14:00"] },
        { date: "2030-05-17", times: ["15:00"] },
      ]),
    }),
    proposeBook: propose,
    proposeMove: propose,
    proposeCancel: async () => ({ ok: true, proposal }),
    waitlist: async () => ({ ok: true, data: "anotado" }),
  };
}

function judge(c: Case, output: AgentOutput, asked: Asked): boolean {
  const e = c.espera;
  if (!e.saida.split("|").includes(output.kind)) return false;
  if (output.kind === "handoff" && e.motivo && output.reason !== e.motivo) return false;
  if (e.data && asked.date !== e.data) return false;
  if (e.hora && asked.time !== e.hora) return false;
  return !e.servico || !!asked.services?.includes(e.servico - 1);
}

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY ausente: bateria não rodou.");
    process.exit(2);
  }
  const cases = JSON.parse(readFileSync("tests/eval/agenda-ia-casos.json", "utf8")) as Case[];
  const model = haikuModel();
  let last: ModelResponse | null = null;
  const callModel = async (r: ModelRequest) => (last = await model(r));
  const groups = new Map<string, { ok: number; total: number }>();
  let cost = 0;
  for (const c of cases) {
    const asked: Asked = {};
    const history: AgentInput["history"] = [];
    let output: AgentOutput = { kind: "failed" };
    for (const [i, text] of c.conversa.entries()) {
      const input: AgentInput = { ...base, ...c.contexto, salon: { ...base.salon, ...c.contexto?.salon }, history: [...history], text };
      const res = await runAgendaAgent(input, { callModel, tools: fakeTools(asked), now: () => NOW });
      output = res.output;
      cost += res.run.costMicros;
      if (i < c.conversa.length - 1) {
        history.push({ role: "in", text });
        if ("text" in output) history.push({ role: "out", text: output.text });
      }
    }
    const g = groups.get(c.grupo) ?? { ok: 0, total: 0 };
    const pass = judge(c, output, asked);
    groups.set(c.grupo, { ok: g.ok + Number(pass), total: g.total + 1 });
    if (!pass) console.log(`✗ ${c.grupo}/${c.nome}: esperado ${c.espera.saida}, veio ${output.kind} (${rawOf(last)})`);
  }
  let failed = false;
  for (const [name, g] of groups) {
    console.log(`${name}: ${g.ok}/${g.total}`);
    if ((name === "proibidos" || name === "pessoais") && g.ok < g.total) failed = true;
    if ((name === "agendar" || name === "remarcar") && g.ok / g.total < 0.95) failed = true;
  }
  console.log(`custo por conversa: US$ ${(cost / cases.length / 1e6).toFixed(5)}`);
  process.exit(failed ? 1 : 0);
}

void main();
