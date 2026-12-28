/**
 * Conversa simulada da Agenda automática: um "cliente" improvisa em cima de um objetivo, com erros e mudanças de ideia,
 * e o agente de verdade responde numa agenda de mentira. Repete as regras do worker (`agenda-ia/run.ts`): "sim" puro não
 * chama o modelo, só grava depois de uma proposta aceita e para no limite de respostas.
 */
import { runAgendaAgent, type AgentInput } from "@/features/agenda-ia/agent";
import { AGENT_LIMITS } from "@/features/agenda-ia/limits";
import { proposalText, type Proposal } from "@/features/agenda-ia/proposal";
import type { AgendaTools, ProposeResult } from "@/features/agenda-ia/tools";
import * as text from "@/features/agenda-ia/texts";
import { isPlainYes } from "@/features/agenda-ia/yes";
import type { ModelRequest, ModelResponse } from "@/features/ai/haiku";
import { addDays, toInstant } from "@/lib/dates";

export type Ending = "agendou" | "remarcou" | "cancelou" | "chamou" | "silencio" | "nada";
export type HumanCase = {
  nome: string;
  grupo: string;
  jeito: string;
  objetivo: string;
  abertura: string[];
  /** Finais aceitos, separados por "|". */
  final: string;
  servico?: number;
  data?: string;
  hora?: string;
  /** Já tem limpeza na quinta às 14:00. */
  marcado?: boolean;
  /** null = ainda não é cliente. */
  cliente?: null;
};
/** O que o modelo devolveu por último, para explicar uma falha no relatório. */
export const rawOf = (r: ModelResponse | null) =>
  r ? `${r.stop_reason}: ${r.content.map((b) => (b.type === "text" ? b.text : `${b.name} ${JSON.stringify(b.input)}`)).join(" | ")}` : "sem resposta";

export type Line = { role: "in" | "out"; text: string };
export type Played = { lines: Line[]; ending: Ending; done: Proposal | null; asked: number; failures: number; costMicros: number; calls: number; problems: string[] };

export const NOW = new Date("2030-05-13T10:00:00-03:00"); // segunda
const TAKEN = new Set(["2030-05-15 11:00"]);
const SALON = "Studio Lume";
const SERVICES = [
  { name: "Limpeza de pele", priceCents: 12000, durationMin: 60 },
  { name: "Design de sobrancelha", priceCents: 4500, durationMin: 30 },
];
const HOURS = Array.from({ length: 18 }, (_, i) => `${String(9 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
const PERIOD = { manha: ["00:00", "12:00"], tarde: ["12:00", "18:00"], noite: ["18:00", "24:00"] } as const;
const MAX_TURNS = 8;

const weekday = (date: string) => toInstant(date, "12:00").getUTCDay();
const free = (date: string, time: string) => weekday(date) % 6 !== 0 && HOURS.includes(time) && !TAKEN.has(`${date} ${time}`) && toInstant(date, time) > NOW;

function agenda(c: HumanCase): AgendaTools {
  const id = "00000000-0000-4000-8000-000000000001";
  const old = { appointmentId: id, from: "2030-05-16T17:00:00.000Z" };
  const slot = (date: string, time: string, p: Proposal): ProposeResult => (free(date, time) ? { ok: true, proposal: p } : { ok: false, reason: "horario_indisponivel_use_ver_horarios" });
  return {
    slots: async (i) => {
      const from = i.from && i.from > "2030-05-13" ? i.from : "2030-05-13";
      const [min, max] = i.period ? PERIOD[i.period] : ["00:00", "24:00"];
      const days = Array.from({ length: 7 }, (_, k) => addDays(from, k));
      const found = days.map((d) => HOURS.filter((h) => free(d, h) && h >= min && h < max).map((h) => `${d} ${h}`)).filter((d) => d.length).slice(0, 3);
      const list = [0, 1, 2, 3].flatMap((k) => found.map((d) => d[k])).filter((s): s is string => !!s).slice(0, 4).sort();
      return { ok: true, data: list.length ? { horarios: list } : "sem_horario" };
    },
    proposeBook: async (i) =>
      slot(i.date, i.time, {
        kind: "book",
        serviceIds: i.services.map(String),
        professionalId: id,
        date: i.date,
        time: i.time,
        priceCents: i.services.reduce((n, k) => n + SERVICES[k]!.priceCents, 0),
        name: i.name,
      }),
    proposeMove: async (i) => slot(i.date, i.time, { kind: "move", ...old, date: i.date, time: i.time }),
    proposeCancel: async () => (c.marcado ? { ok: true, proposal: { kind: "cancel", ...old } } : { ok: false, reason: "APPOINTMENT_CLOSED" }),
    waitlist: async () => ({ ok: true, data: "anotado_na_lista_de_espera" }),
  };
}

const names = (p: Proposal) => ({ services: p.kind === "book" ? p.serviceIds.map((i) => SERVICES[Number(i)]!.name).join(" + ") : SERVICES[0]!.name });
const DONE = { book: "agendou", move: "remarcou", cancel: "cancelou" } as const;
const CONFIRMED = { book: "Agendado! Te esperamos.", move: "Horário trocado.", cancel: "Cancelado." } as const;

/** `customer` devolve a próxima mensagem do cliente, ou null quando ele encerra. */
export async function play(
  c: HumanCase,
  deps: { callModel: (r: ModelRequest) => Promise<ModelResponse>; customer: (c: HumanCase, lines: Line[]) => Promise<string | null> },
): Promise<Played> {
  const out: Played = { lines: [], ending: "nada", done: null, asked: 0, failures: 0, costMicros: 0, calls: 0, problems: [] };
  const tools = agenda(c);
  let pending: Proposal | null = null;
  let replies = 0;
  let said = c.abertura.join("\n");
  const answer = (body: string) => {
    out.lines.push({ role: "out", text: replies ? body : `${text.intro(SALON)} ${body}` });
    replies++;
  };
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const history = [...out.lines];
    out.lines.push({ role: "in", text: said });
    if (replies >= AGENT_LIMITS.repliesPerConversation) {
      out.problems.push("bateu no limite de respostas da conversa");
      out.ending = "chamou";
      break;
    }
    let accepted = pending !== null && isPlainYes(said);
    if (!accepted) {
      const input: AgentInput = {
        salon: { name: SALON, address: "Rua das Flores, 10", hours: ["segunda a sexta 09:00 às 18:00", "sábado e domingo fechado"], rules: "" },
        services: SERVICES,
        upcoming: c.marcado ? [{ label: "quinta às 14:00", services: SERVICES[0]!.name }] : [],
        client: c.cliente === null ? { firstName: null, known: false } : { firstName: "Ana", known: true },
        levels: { book: "auto", reschedule: "auto", cancel: "ask" },
        windowDays: 30,
        waitlistOn: true,
        pending: pending && proposalText(pending, names(pending), NOW),
        history,
        text: said,
      };
      let last: ModelResponse | null = null;
      const callModel = async (r: ModelRequest) => (last = await deps.callModel(r));
      const { output, run } = await runAgendaAgent(input, { callModel, tools, now: () => NOW });
      out.costMicros += run.costMicros;
      out.calls++;
      if (output.kind === "silent") {
        out.ending = replies ? out.ending : "silencio";
        break;
      }
      if (output.kind === "handoff" || output.kind === "failed") {
        if (output.kind === "failed") {
          out.failures++;
          out.problems.push(`a IA falhou (formato, trava de texto ou erro do modelo) ${rawOf(last)}`);
        }
        answer(output.kind === "failed" ? text.failure : text.callPerson(SALON));
        out.ending = "chamou";
        break;
      }
      if (output.kind === "proposal") {
        pending = output.proposal;
        out.asked++;
        answer(proposalText(pending, names(pending), NOW));
      } else if (output.kind === "accept") accepted = true;
      else answer(output.text);
    }
    if (accepted && pending) {
      out.done = pending;
      out.ending = DONE[pending.kind];
      answer(CONFIRMED[pending.kind]);
      break;
    }
    const next = await deps.customer(c, out.lines);
    if (next === null) break;
    said = next;
  }
  if (!c.final.split("|").includes(out.ending)) out.problems.push(`terminou em "${out.ending}", esperado "${c.final}"`);
  const p = out.done;
  if (p && p.kind !== "cancel") {
    if (c.data && p.date !== c.data) out.problems.push(`dia ${p.date}, esperado ${c.data}`);
    if (c.hora && p.time !== c.hora) out.problems.push(`hora ${p.time}, esperada ${c.hora}`);
    if (c.servico && p.kind === "book" && !p.serviceIds.includes(String(c.servico - 1))) out.problems.push("serviço errado");
  }
  return out;
}
