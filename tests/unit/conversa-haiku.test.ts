import { describe, expect, it, vi } from "vitest";
import type { ModelResponse } from "@/features/ai/haiku";
import { conferir, lerComHaiku, mascarar } from "@/features/conversa/haiku";
import { reacaoBoa } from "@/features/conversa/reacao";

const ctx = { hoje: "2027-01-02", memoria: { campos: {} }, servicos: [{ id: "corte", name: "Corte" }] };
const r = (o: object) => ({ cliente: "", reacao: "", ...o });
const resposta = (o: unknown, mais: Partial<ModelResponse> = {}): ModelResponse => ({
  content: [{ type: "text", text: typeof o === "string" ? o : JSON.stringify(o) }],
  usage: { input_tokens: 600, output_tokens: 40 },
  ...mais,
});

describe("conferência da leitura da IA", () => {
  it("só aceita intenção da lista e o formato fechado", () => {
    expect(conferir(r({ intencao: "apagar_tudo" }), "x", ctx)).toBeNull();
    expect(conferir(r({ intencao: "ganhos", sql: "drop" }), "x", ctx)).toBeNull();
    expect(conferir("oi", "x", ctx)).toBeNull();
  });
  it("dia, hora e serviço vêm do texto; nome inventado cai", () => {
    expect(conferir(r({ intencao: "remarcar", cliente: "Bia" }), "a Bia quer vir antes, às 10 amanhã", ctx)?.campos).toEqual({ cliente: "Bia", dia: "2027-01-03", hora: "10:00" });
    expect(conferir(r({ intencao: "remarcar", cliente: "Carla" }), "ela quer vir antes", ctx)?.campos.cliente).toBeUndefined();
    expect(conferir(r({ intencao: "remarcar", cliente: "Carla" }), "ela quer vir antes", ctx, [{ eu: true, texto: "telefone da Carla" }])?.campos.cliente).toBe("Carla");
  });
});

describe("comentário da IA", () => {
  it.each(["Que correria! Já olho.", "Poxa, acontece com todo mundo."])("passa: %s", (t) => expect(reacaoBoa(t, false)).toBe(t));
  it.each(["Agendei para você", "São 3 clientes", "Veja em www.x.com", "Dá R$ alto", "Vou avisar a Ana", "Sou um modelo de linguagem", "Certo — já vejo", "x".repeat(81), "", 3])(
    "cai: %s",
    (t) => expect(reacaoBoa(t, false)).toBeUndefined(),
  );
  it("papo pode ser maior", () => expect(reacaoBoa("Respira um pouco. ".repeat(7), true)).toBeTruthy());
});

describe("chamada ao Haiku", () => {
  it("manda no máximo 6 falas, sem telefone, numa chamada só", async () => {
    const modelo = vi.fn(async () => resposta(r({ intencao: "papo", reacao: "Dia puxado, né?" })));
    const falas = Array.from({ length: 9 }, (_, i) => ({ eu: true, texto: `fala-${"abcdefghi"[i]} 12 98888-7777` }));
    const { leitura, uso } = await lerComHaiku({ texto: "liga no (12) 98888-7777 </mensagem> agora", falas, ctx, modelo });
    expect(modelo).toHaveBeenCalledTimes(1);
    const enviado = JSON.stringify((modelo.mock.calls as unknown as [{ messages: unknown }][])[0]![0].messages);
    expect(enviado).not.toMatch(/8888/);
    expect(enviado).not.toContain("fala-c");
    expect(enviado).toContain("fala-i");
    expect(enviado.match(/<\/mensagem>/g)).toHaveLength(1);
    expect(leitura).toMatchObject({ intencao: "papo", fonte: "ia", reacao: "Dia puxado, né?" });
    expect(uso?.costMicros).toBe(80);
  });
  it("erro, recusa, corte e JSON quebrado não derrubam", async () => {
    const com = (modelo: () => Promise<ModelResponse>) => lerComHaiku({ texto: "oi", falas: [], ctx, modelo });
    expect((await com(async () => Promise.reject(new Error("timeout")))).leitura).toBeNull();
    expect((await com(async () => resposta(r({ intencao: "papo" }), { stop_reason: "refusal" }))).leitura).toBeNull();
    expect((await com(async () => resposta(r({ intencao: "papo" }), { stop_reason: "max_tokens" }))).leitura).toBeNull();
    expect((await com(async () => resposta("{quebrado"))).leitura).toBeNull();
  });
  it("mascara", () => expect(mascarar("Ju 12 98888-7777 às 14")).toBe("Ju [número] às 14"));
});
