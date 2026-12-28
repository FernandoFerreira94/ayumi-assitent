import { describe, expect, it } from "vitest";
import { agentTakes } from "@/features/agenda-ia/route-rules";

const levels = { book: "ask", reschedule: "ask", cancel: "ask" } as const;
const base: Parameters<typeof agentTakes>[0] = { on: true, known: true, guestsOn: false, step: "reply", intent: null, hasTarget: false, followUp: false, ambiguous: false, levels };

describe("agentTakes", () => {
  it.each([
    ["texto livre sem alvo vai para a IA", {}, true],
    ["desligada", { on: false }, false],
    ["sem cadastro com a opção desligada", { known: false }, false],
    ["sem cadastro com a opção ligada", { known: false, guestsOn: true }, true],
    ["resposta a uma pergunta nossa segue como hoje", { followUp: true }, false],
    ["ambígua segue como hoje", { ambiguous: true }, false],
    ["confirmar presença segue como hoje", { intent: "confirm" as const }, false],
    ["remarcar com nível desligado", { intent: "reschedule" as const, levels: { ...levels, reschedule: "off" as const } }, false],
    ["remarcar com nível ligado, mesmo com alvo", { intent: "reschedule" as const, hasTarget: true }, true],
    ["cancelar com nível desligado", { intent: "cancel" as const, levels: { ...levels, cancel: "off" as const } }, false],
    ["cancelar com nível ligado", { intent: "cancel" as const, step: "loose" as const }, true],
    ["texto livre sobre um agendamento com alvo segue como hoje", { hasTarget: true }, false],
  ])("%s", (_name, patch, expected) => {
    expect(agentTakes({ ...base, ...(patch as Partial<typeof base>) })).toBe(expected);
  });
});
