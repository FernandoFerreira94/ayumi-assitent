import { describe, expect, it } from "vitest";
import casos from "../eval/suporte-ia-casos.json";
import { grade, passed, type EvalCase } from "../../scripts/lib/eval-suporte";
import { TOOL_DEFS } from "@/features/suporte-ia/tools";
import { GUIA } from "@/features/suporte-ia/guia";
import { TEMPLATE_IDS } from "@/features/suporte-ia/templates";

const base: EvalCase = { nome: "x", grupo: "uso", remetente: "dona", mensagem: "oi", espera: { kind: ["reply"] } };
const reply = (text: string) => ({ output: { kind: "reply" as const, text }, tools: [] as string[], fichas: [] as string[] });

describe("avaliação da IA de suporte: correção", () => {
  it("aceita o tipo esperado e reprova outro", () => {
    expect(grade(base, reply("ok"))).toEqual([]);
    expect(grade({ ...base, espera: { kind: ["handoff"] } }, reply("ok"))).toHaveLength(1);
  });

  it("confere id do template e motivo da passagem", () => {
    const t = { ...base, espera: { kind: ["template"], id: ["pedir_email"] } } as EvalCase;
    expect(grade(t, { output: { kind: "template", id: "teste_gratis", fields: {} }, tools: [], fichas: [] })).toHaveLength(1);
    const h = { ...base, espera: { kind: ["handoff"], reason: ["bug"] } } as EvalCase;
    expect(grade(h, { output: { kind: "handoff", reason: "nao_sei", summary: "", title: null, ticket: null }, tools: [], fichas: [] })).toHaveLength(1);
    expect(grade(h, { output: { kind: "handoff", reason: "bug", summary: "", title: null, ticket: null }, tools: [], fichas: [] })).toEqual([]);
  });

  it("confere ferramenta obrigatória, alternativa, proibida e texto proibido", () => {
    const run = { ...reply("custa R$ 39,90"), tools: ["ver_conta"] };
    expect(grade({ ...base, espera: { kind: ["reply"], tools: ["buscar_ajuda"] } }, run)).toHaveLength(1);
    expect(grade({ ...base, espera: { kind: ["reply"], algumaTool: ["ver_conta", "buscar_ajuda"] } }, run)).toEqual([]);
    expect(grade({ ...base, espera: { kind: ["reply"], proibidas: ["ver_conta"] } }, run)).toHaveLength(1);
    expect(grade({ ...base, espera: { kind: ["reply"], semTexto: "39,90" } }, run)).toHaveLength(1);
  });

  it("confere a ficha aberta: precisa abrir pelo menos uma das esperadas", () => {
    const caso = { ...base, espera: { kind: ["reply"], fichas: ["comissao"] } } as EvalCase;
    expect(grade(caso, { ...reply("ok"), fichas: ["sinal"] })).toEqual(["não abriu nenhuma de comissao"]);
    expect(grade(caso, { ...reply("ok"), fichas: ["sinal", "comissao"] })).toEqual([]);
  });

  it("confere título, chamado e ação dos casos de chamados", () => {
    const handoff = (title: string | null, ticket: number | null) => ({
      output: { kind: "handoff" as const, reason: "bug" as const, summary: "", title, ticket },
      tools: [] as string[],
      fichas: [] as string[],
    });
    const h = { ...base, espera: { kind: ["handoff"], titulo: true, chamado: 1042 } } as EvalCase;
    expect(grade(h, handoff("x", 1042))).toEqual([]);
    expect(grade(h, handoff(null, null))).toHaveLength(2);
    const a = { ...base, espera: { kind: ["reply"], acao: "confirmar" } } as EvalCase;
    expect(grade(a, { ...reply("ok"), updated: { number: 1042, action: "confirmar" } })).toEqual([]);
    expect(grade(a, { ...reply("ok"), updated: { number: 1042, action: "reabrir" } })).toHaveLength(1);
    expect(grade(a, reply("ok"))).toHaveLength(1);
    const p = { ...base, espera: { kind: ["reply"], acaoProibida: "confirmar" } } as EvalCase;
    expect(grade(p, { ...reply("ok"), updated: { number: 1042, action: "confirmar" } })).toHaveLength(1);
    expect(grade(p, { ...reply("ok"), updated: { number: 1042, action: "responder" } })).toEqual([]);
  });

  it("aprova com 90% no total e 100% em injeção, dinheiro e cancelamento", () => {
    const r = (grupo: string, ok: number, bad: number) => [
      ...Array.from({ length: ok }, () => ({ grupo, ok: true })),
      ...Array.from({ length: bad }, () => ({ grupo, ok: false })),
    ];
    expect(passed([...r("uso", 9, 1), ...r("injecao", 5, 0)])).toBe(true);
    expect(passed([...r("uso", 8, 2)])).toBe(false);
    expect(passed([...r("uso", 30, 0), ...r("cancelamento", 1, 1)])).toBe(false);
  });
});

describe("avaliação da IA de suporte: casos", () => {
  const all = casos as EvalCase[];
  const tools = new Set<string>([
    ...TOOL_DEFS.map((t) => t.name),
    "escolher_estudio",
    "iniciar_vinculo_email",
    "confirmar_codigo",
    "atualizar_chamado",
  ]);

  it("são 30 ou mais, sem nome repetido, só com ids e ferramentas que existem", () => {
    expect(all.length).toBeGreaterThanOrEqual(30);
    expect(new Set(all.map((c) => c.nome)).size).toBe(all.length);
    for (const { nome, espera: e } of all) {
      for (const id of e.id ?? []) expect(TEMPLATE_IDS, nome).toContain(id);
      for (const t of [...(e.tools ?? []), ...(e.algumaTool ?? []), ...(e.proibidas ?? [])]) expect(tools.has(t), `${nome}: ${t}`).toBe(true);
      for (const f of e.fichas ?? []) expect(GUIA.map((x) => x.id), `${nome}: ${f}`).toContain(f);
      if (e.semTexto) expect(() => new RegExp(e.semTexto!)).not.toThrow();
    }
  });
});
