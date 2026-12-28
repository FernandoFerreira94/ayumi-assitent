import { describe, expect, it } from "vitest";
import type { ModelRequest, ModelResponse } from "@/features/ai/haiku";
import { interpretOwner } from "@/features/comandos-dono/interpret";

const answer = (text: string): ModelResponse => ({ content: [{ type: "text", text }], usage: { input_tokens: 10, output_tokens: 5 } });
const json = (o: object) =>
  answer(JSON.stringify({ tipo: "pedido", nome: null, telefone: null, email: null, nota: null, dias: null, boas_vindas: false, termo: null, ...o }));
const run = (res: ModelResponse | Error, open: Parameters<typeof interpretOwner>[0]["open"] = null) => {
  const seen: ModelRequest[] = [];
  return interpretOwner({ text: "salva a Maria", history: [], open }, async (req) => {
    seen.push(req);
    if (res instanceof Error) throw res;
    return res;
  }).then((r) => ({ ...r, seen }));
};

describe("interpretar o pedido do dono", () => {
  it("lê um pedido válido e soma o uso", async () => {
    const r = await run(json({ nome: "Maria", dias: 30, boas_vindas: true }));
    expect(r.read).toEqual({ tipo: "pedido", form: { nome: "Maria", telefone: null, email: null, nota: null, dias: 30, boas_vindas: true } });
    expect(r.usage).toEqual({ input: 10, output: 5, cacheRead: 0, cacheWrite: 0 });
    expect(r.seen[0]!.format).toBeDefined();
    expect(r.seen[0]!.tools).toEqual([]);
    expect(r.seen[0]!.maxTokens).toBe(300);
  });
  it("lê busca, o que não faz e conversa comum", async () => {
    expect((await run(json({ tipo: "buscar", termo: "Maria" }))).read).toEqual({ tipo: "buscar", termo: "Maria" });
    expect((await run(json({ tipo: "nao_faz" }))).read).toEqual({ tipo: "nao_faz" });
    expect((await run(json({ tipo: "outro" }))).read).toEqual({ tipo: "outro" });
  });
  it("saída inválida ou erro viram null", async () => {
    expect((await run(answer("não sei"))).read).toBeNull();
    expect((await run(json({ tipo: "apagar_tudo" }))).read).toBeNull();
    expect((await run(json({ tipo: "buscar" }))).read).toBeNull();
    expect((await run(new Error("timeout"))).read).toBeNull();
  });
  it("o pedido aberto vai para o modelo como dado", async () => {
    const r = await run(json({}), { nome: "Ana", telefone: null, email: null, nota: null, dias: 7, boas_vindas: false });
    expect(String(r.seen[0]!.messages[0]!.content)).toContain('<pedido_aberto>{"nome":"Ana"');
  });
});
