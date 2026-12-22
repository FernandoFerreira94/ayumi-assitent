import { describe, expect, it, vi } from "vitest";
import { PLANS_BOLHA, knowledgeText, priceLine } from "@/features/bolha/knowledge";
import { anthropicBolha, parseBolhaOutput, sanitizeOutput } from "@/features/bolha/reply";

describe("parseBolhaOutput", () => {
  it("lê o JSON válido", () => {
    expect(parseBolhaOutput('{"text":"Oi!","handoff":false,"video":null}')).toEqual({
      text: "Oi!",
      handoff: false,
      video: null,
    });
  });
  it("aceita JSON cercado de texto", () => {
    expect(parseBolhaOutput('ok {"text":"Oi","handoff":true,"video":"agenda"} fim')).toEqual({
      text: "Oi",
      handoff: true,
      video: "agenda",
    });
  });
  it("vídeo desconhecido é inválido", () => {
    expect(parseBolhaOutput('{"text":"Oi","handoff":false,"video":"outro"}')).toBeNull();
  });
  it("sem JSON ou texto vazio é inválido", () => {
    expect(parseBolhaOutput("Olá, tudo bem?")).toBeNull();
    expect(parseBolhaOutput('{"text":"  ","handoff":false,"video":null}')).toBeNull();
  });
  it("corta texto longo em 600 caracteres", () => {
    const out = parseBolhaOutput(JSON.stringify({ text: "a".repeat(900), handoff: false, video: null }));
    expect(out?.text).toHaveLength(600);
  });
});

describe("sanitizeOutput", () => {
  const o = { text: "Custa R$ 39,90 por mês", handoff: false, video: null };
  it("troca preço pela frase de pendência enquanto os valores estão pendentes", () => {
    expect(sanitizeOutput(o, { ...PLANS_BOLHA, pending: true }).text).toBe(
      priceLine({ ...PLANS_BOLHA, pending: true }),
    );
  });
  it("mantém o texto quando os preços estão fechados", () => {
    expect(sanitizeOutput(o, { ...PLANS_BOLHA, pending: false }).text).toBe(o.text);
  });
});

describe("knowledgeText", () => {
  it("não cita pessoa da equipe e traz o link, sem Bolha nem PARAR", () => {
    const k = knowledgeText();
    expect(k).not.toMatch(/fernando/i);
    expect(k).not.toMatch(/bolha|PARAR/);
    expect(k).toContain(PLANS_BOLHA.signupUrl);
  });
  it("sem valor em reais enquanto pendente", () => {
    expect(knowledgeText({ ...PLANS_BOLHA, pending: true })).not.toMatch(/R\$\s?\d/);
  });
});

describe("anthropicBolha", () => {
  const ok = { content: [{ type: "text", text: '{"text":"Oi!","handoff":false,"video":null}' }] };

  it("chama o Haiku com base em cache, limite de tokens e histórico", async () => {
    const create = vi.fn().mockResolvedValue(ok);
    const ask = anthropicBolha({ messages: { create } } as never);
    const out = await ask(
      [
        { role: "in", text: "oi" },
        { role: "out", text: "Olá!" },
      ],
      "quanto custa?",
    );
    expect(out).toEqual({ text: "Oi!", handoff: false, video: null });
    const [params] = create.mock.calls[0];
    expect(params.model).toBe("claude-haiku-5-5");
    expect(params.max_tokens).toBe(350);
    expect(params.system).toHaveLength(2);
    expect(params.system[1].cache_control).toEqual({ type: "ephemeral" });
    expect(params.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(params.messages.at(-1).content).toContain("quanto custa?");
  });

  it("falha do cliente vira null", async () => {
    const ask = anthropicBolha({ messages: { create: vi.fn().mockRejectedValue(new Error("x")) } } as never);
    expect(await ask([], "oi")).toBeNull();
  });

  it("sem chave e sem cliente devolve null", async () => {
    const prev = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    expect(await anthropicBolha()([], "oi")).toBeNull();
    if (prev !== undefined) process.env.ANTHROPIC_API_KEY = prev;
  });
});
