import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { costOf, HAIKU_MODEL, type ModelRequest, type ModelResponse, type Usage } from "@/features/ai/haiku";
import type { HistoryItem } from "@/features/bolha/reply";
import { errCode } from "@/lib/log";
import { guardReply, promisesToCheck } from "./guard";
import { AGENDA_RULES, contextBlock, PROMPT_VERSION, type AgentContext } from "./prompt";
import type { Proposal } from "./proposal";
import { AGENDA_TOOL_DEFS, type AgendaTools, type Period, type ProposeResult, type ToolResult } from "./tools";
import { hasHesitation } from "./yes";

const MAX_TOKENS = 500;
const MAX_TOOL_CALLS = 3;
const HISTORY_LIMIT = 10;
const INPUT_MAX = 1_000;

export type HandoffReason = "pediu_pessoa" | "reclamacao" | "dinheiro" | "saude" | "nao_sei" | "nao_faz";
const REASONS: ReadonlySet<string> = new Set<HandoffReason>(["pediu_pessoa", "reclamacao", "dinheiro", "saude", "nao_sei", "nao_faz"]);

export type AgentInput = AgentContext & { history: HistoryItem[]; text: string; pendingProposal?: Proposal | null };

export type AgentOutput =
  | { kind: "reply"; text: string }
  | { kind: "proposal"; proposal: Proposal }
  | { kind: "accept" }
  | { kind: "handoff"; reason: HandoffReason }
  | { kind: "silent" }
  | { kind: "misunderstood"; text: string }
  | { kind: "failed" };

export type RunLog = {
  output: AgentOutput["kind"];
  tools: string[];
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  costMicros: number;
  latencyMs: number;
  model: string;
  promptVersion: string;
};

export type AgentDeps = { callModel(req: ModelRequest): Promise<ModelResponse>; tools: AgendaTools; now(): Date };

type Call = Extract<ModelResponse["content"][number], { type: "tool_use" }>;

/** Turnos alternados começando pela pessoa (exigência da API). */
function toMessages(history: HistoryItem[], text: string): Anthropic.MessageParam[] {
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const h of [...history.slice(-HISTORY_LIMIT), { role: "in" as const, text }]) {
    const role = h.role === "in" ? "user" : "assistant";
    const content = h.role === "in" ? h.text.slice(0, INPUT_MAX) : h.text;
    if (!content.trim()) continue;
    const last = out.at(-1);
    if (last?.role === role) last.content += `\n${content}`;
    else {
      if (!out.length && role === "assistant") out.push({ role: "user", content: "(início da conversa)" });
      out.push({ role, content });
    }
  }
  return out;
}

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isHour = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const PERIODS: readonly Period[] = ["manha", "tarde", "noite"];
const isPeriod = (v: unknown): v is Period => PERIODS.includes(v as Period);

/** Número da lista (1, 2, …) para índice; null = não existe. */
const index = (v: unknown, size: number) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= size ? (v as number) - 1 : null);
function indexes(v: unknown, size: number): number[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > 3) return null;
  const list = v.map((n) => index(n, size));
  return list.every((n): n is number => n !== null) ? [...new Set(list)] : null;
}

type Step = { end: AgentOutput } | { result: ToolResult };
const bad = (data: string): Step => ({ result: { ok: false, data } });
const keyOf = (p: Proposal) =>
  p.kind === "book" ? `book ${[...p.serviceIds].sort().join()} ${p.date} ${p.time}` : p.kind === "move" ? `move ${p.appointmentId} ${p.date} ${p.time}` : `cancel ${p.appointmentId}`;
/** Repetir a mesma pergunta prendia a conversa: a pessoa dizia "sim, mas…" e o modelo propunha de novo até o limite. */
const proposed = (r: ProposeResult, pending?: Proposal | null): Step => {
  if (!r.ok) return bad(r.reason);
  if (pending && keyOf(pending) === keyOf(r.proposal)) return bad("proposta_ja_perguntada: se a pessoa aceitou, use aceitar_proposta; se perguntou algo, use responder");
  return { end: { kind: "proposal", proposal: r.proposal } };
};

async function runTool(call: Call, input: AgentInput, tools: AgendaTools): Promise<Step> {
  const a = (call.input ?? {}) as Record<string, unknown>;
  const services = () => indexes(a.servicos, input.services.length);
  const appointment = (v: unknown) => index(v, input.upcoming.length);
  const notDoing: Step = { end: { kind: "handoff", reason: "nao_faz" } };
  switch (call.name) {
    case "ver_horarios": {
      const s = services();
      if (!s) return bad("servico_invalido");
      const upcoming = a.remarcar === undefined ? undefined : appointment(a.remarcar);
      if (upcoming === null) return bad("horario_invalido");
      return {
        result: await tools.slots({
          services: s,
          from: isDay(a.a_partir_de) ? a.a_partir_de : undefined,
          period: isPeriod(a.periodo) ? a.periodo : undefined,
          upcoming,
        }),
      };
    }
    case "propor_agendamento": {
      if (input.levels.book === "off") return notDoing;
      const s = services();
      if (!s) return bad("servico_invalido");
      if (!isDay(a.data) || !isHour(a.hora)) return bad("data_ou_hora_invalida");
      const name = typeof a.nome === "string" ? a.nome.trim().slice(0, 80) : "";
      if (!input.client.known && !name) return bad("pergunte_o_nome");
      return proposed(await tools.proposeBook({ services: s, date: a.data, time: a.hora, name: name || undefined }), input.pendingProposal);
    }
    case "propor_remarcacao": {
      if (input.levels.reschedule === "off") return notDoing;
      const i = appointment(a.horario);
      if (i === null) return bad("horario_invalido");
      if (!isDay(a.data) || !isHour(a.hora)) return bad("data_ou_hora_invalida");
      return proposed(await tools.proposeMove({ upcoming: i, date: a.data, time: a.hora }), input.pendingProposal);
    }
    case "propor_cancelamento": {
      if (input.levels.cancel === "off") return notDoing;
      const i = appointment(a.horario);
      return i === null ? bad("horario_invalido") : proposed(await tools.proposeCancel({ upcoming: i }), input.pendingProposal);
    }
    case "aceitar_proposta":
      return input.pending ? { end: { kind: "accept" } } : bad("nao_ha_proposta");
    case "lista_de_espera": {
      const s = services();
      if (!input.waitlistOn || !input.client.known) return bad("indisponivel");
      if (!s) return bad("servico_invalido");
      const days = Array.isArray(a.dias) ? a.dias.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6) : [];
      const shifts = Array.isArray(a.turnos) ? a.turnos.filter(isPeriod) : [];
      return { result: await tools.waitlist({ services: s, days, shifts }) };
    }
    default:
      return bad("ferramenta_desconhecida");
  }
}

/** Saída final (ferramenta `responder`, ou o mesmo JSON em texto); texto livre é falha (nunca vai para a pessoa). */
function parseOutput(raw: string, allowedCents: ReadonlySet<number>): AgentOutput | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (v.kind === "silent") return { kind: "silent" };
  // Pedir uma pessoa nunca é falha: motivo fora da lista vira "não sei"
  if (v.kind === "handoff") return { kind: "handoff", reason: REASONS.has(v.reason as string) ? (v.reason as HandoffReason) : "nao_sei" };
  if ((v.kind === "reply" || v.kind === "misunderstood") && typeof v.text === "string") {
    const text = guardReply(v.text, allowedCents);
    return text ? { kind: v.kind, text } : null;
  }
  return null;
}

export async function runAgendaAgent(received: AgentInput, deps: AgentDeps): Promise<{ output: AgentOutput; run: RunLog }> {
  // Recuou: para o modelo (e para o "mesma proposta = aceitou") não há nada esperando resposta
  const input = hasHesitation(received.text) ? { ...received, pending: null, pendingProposal: null } : received;
  const started = deps.now().getTime();
  const usage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const used: string[] = [];
  const allowed = new Set(input.services.map((s) => s.priceCents));
  const messages = toMessages(input.history, input.text);
  let output: AgentOutput = { kind: "failed" };
  let nudged = false;
  try {
    loop: for (;;) {
      const res = await deps.callModel({
        system: [
          { type: "text", text: AGENDA_RULES, cache_control: { type: "ephemeral" } },
          { type: "text", text: contextBlock(input, deps.now()) },
        ],
        messages,
        tools: AGENDA_TOOL_DEFS,
        maxTokens: MAX_TOKENS,
        // Sem obrigar, o Haiku escrevia "vou verificar" em texto solto e não consultava a agenda
        toolChoice: used.length < MAX_TOOL_CALLS ? { type: "any" } : { type: "tool", name: "responder" },
      });
      usage.input += res.usage.input_tokens;
      usage.output += res.usage.output_tokens;
      usage.cacheRead += res.usage.cache_read_input_tokens ?? 0;
      usage.cacheWrite += res.usage.cache_creation_input_tokens ?? 0;
      const calls = res.content.filter((b): b is Call => b.type === "tool_use");
      if (!calls.length) {
        output = parseOutput(res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""), allowed) ?? { kind: "failed" };
        break;
      }
      const said = calls.find((c) => c.name === "responder");
      // Prometeu consultar em vez de consultar: devolve uma vez; na segunda, é falha
      const promise = said && calls.length === 1 && promisesToCheck(String((said.input as { text?: unknown })?.text ?? ""));
      if (promise) {
        if (nudged) break;
        nudged = true;
        messages.push({ role: "assistant", content: [{ ...said, input: said.input ?? {} }] as Anthropic.ToolUseBlockParam[] });
        messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: said.id, content: '"consulte_agora"', is_error: true }] });
        continue;
      }
      // Junto com uma consulta, a resposta veio antes do resultado: vale a consulta
      if (said && calls.length === 1) {
        used.push(said.name);
        output = parseOutput(JSON.stringify(said.input ?? {}), allowed) ?? { kind: "failed" };
        break;
      }
      const work = calls.filter((c) => c.name !== "responder");
      if (used.length + work.length > MAX_TOOL_CALLS) break;
      messages.push({ role: "assistant", content: work.map((c) => ({ ...c, input: c.input ?? {} })) as Anthropic.ToolUseBlockParam[] });
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const c of work) {
        used.push(c.name);
        const step = await runTool(c, input, deps.tools);
        if ("end" in step) {
          output = step.end;
          break loop;
        }
        results.push({ type: "tool_result", tool_use_id: c.id, content: JSON.stringify(step.result.data), is_error: !step.result.ok });
      }
      messages.push({ role: "user", content: results });
    }
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "agenda_agent_failed", ...errCode(e) }));
    output = { kind: "failed" };
  }
  return {
    output,
    run: {
      output: output.kind,
      tools: used,
      inputTokens: usage.input,
      outputTokens: usage.output,
      cacheReadTokens: usage.cacheRead,
      costMicros: costOf(usage),
      latencyMs: deps.now().getTime() - started,
      model: HAIKU_MODEL,
      promptVersion: PROMPT_VERSION,
    },
  };
}
