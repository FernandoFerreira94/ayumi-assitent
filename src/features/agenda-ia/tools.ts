// Ferramentas que o modelo pode chamar. Serviço e horário vão pelo número da lista do contexto, nunca por id.
import type Anthropic from "@anthropic-ai/sdk";
import type { Proposal } from "./proposal";

export type Period = "manha" | "tarde" | "noite";
/** Resposta que volta ao modelo. `data` é texto curto ou objeto sem id nem telefone. */
export type ToolResult = { ok: boolean; data: unknown };
export type ProposeResult = { ok: true; proposal: Proposal } | { ok: false; reason: string };

/** Implementadas em `context.ts` (banco). Os índices chegam já conferidos, começando em 0. */
export type AgendaTools = {
  slots(i: { services: number[]; from?: string; period?: Period; upcoming?: number }): Promise<ToolResult>;
  proposeBook(i: { services: number[]; date: string; time: string; name?: string }): Promise<ProposeResult>;
  proposeMove(i: { upcoming: number; date: string; time: string }): Promise<ProposeResult>;
  proposeCancel(i: { upcoming: number }): Promise<ProposeResult>;
  waitlist(i: { services: number[]; days: number[]; shifts: Period[] }): Promise<ToolResult>;
};

const services = { type: "array", items: { type: "integer" }, description: "Números dos serviços na lista do contexto (1, 2, …), no máximo 3." } as const;
const day = { type: "string", description: "Dia no formato AAAA-MM-DD." } as const;
const hour = { type: "string", description: "Hora no formato HH:MM." } as const;
const upcoming = { type: "integer", description: "Número do horário marcado na lista do contexto." } as const;
const period = { type: "string", enum: ["manha", "tarde", "noite"] } as const;

export const AGENDA_TOOL_DEFS: Anthropic.Tool[] = [
  {
    name: "ver_horarios",
    description: "Horários livres de verdade. Use antes de oferecer qualquer horário.",
    input_schema: {
      type: "object",
      properties: { servicos: services, a_partir_de: day, periodo: period, remarcar: upcoming },
      required: ["servicos"],
    },
  },
  {
    name: "propor_agendamento",
    description: "Quando a pessoa escolheu serviço, dia e hora. O sistema pergunta se pode confirmar.",
    input_schema: {
      type: "object",
      properties: { servicos: services, data: day, hora: hour, nome: { type: "string", description: "Nome da pessoa, só se ainda não é cliente." } },
      required: ["servicos", "data", "hora"],
    },
  },
  {
    name: "propor_remarcacao",
    description: "Mudar um horário já marcado para outro dia e hora.",
    input_schema: { type: "object", properties: { horario: upcoming, data: day, hora: hour }, required: ["horario", "data", "hora"] },
  },
  {
    name: "propor_cancelamento",
    description: "Cancelar um horário já marcado.",
    input_schema: { type: "object", properties: { horario: upcoming }, required: ["horario"] },
  },
  {
    name: "aceitar_proposta",
    description: "Só quando há proposta aguardando resposta e a pessoa aceitou sem mudar nada.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "lista_de_espera",
    description: "Quando não há horário e a pessoa quer ser avisada.",
    input_schema: {
      type: "object",
      properties: {
        servicos: services,
        dias: { type: "array", items: { type: "integer" }, description: "0 domingo a 6 sábado." },
        turnos: { type: "array", items: period },
      },
      required: ["servicos", "dias", "turnos"],
    },
  },
];
