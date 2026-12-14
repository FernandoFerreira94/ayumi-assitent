import { describe, expect, it, vi } from "vitest";
import { PLANS, autoAgendaFor } from "@/features/billing/plans";
import { PLANS_BOLHA, brl, knowledgeText, priceLine } from "@/features/bolha/knowledge";
import { RULES, anthropicBolha, parseBolhaOutput, sanitizeOutput, usageLog } from "@/features/bolha/reply";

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
  it("não cita pessoa da equipe e traz PARAR e o link", () => {
    const k = knowledgeText();
    expect(k).not.toMatch(/fernando/i);
    expect(k).toContain("PARAR");
    expect(k).toContain(PLANS_BOLHA.signupUrl);
  });
  it("sem valor em reais enquanto pendente", () => {
    expect(knowledgeText({ ...PLANS_BOLHA, pending: true })).not.toMatch(/R\$\s?\d/);
  });
  it("preços saem do plans.json (fonte única)", () => {
    const ind = PLANS.find((p) => p.kind === "individual")!;
    const k = knowledgeText();
    expect(k).toContain(`${brl(ind.monthCents)}/mês`);
    expect(k).toContain(`${brl(ind.yearCents)}/ano`);
    for (const p of PLANS.filter((x) => x.kind === "empresa")) expect(k).toContain(brl(p.monthCents));
  });
  it("Agenda automática aparece como em desenvolvimento, sem preço", () => {
    const k = knowledgeText();
    const ind = PLANS.find((p) => p.kind === "individual")!;
    expect(k).toMatch(/Agenda automática \(adicional\): Em desenvolvimento/);
    expect(PLANS_BOLHA.plans.find((p) => p.key === "agenda")?.price).toBeNull();
    // Nenhum "+ R$" do adicional na base enquanto ele não existe
    expect(k.split(`+ ${brl(autoAgendaFor(ind.id).monthCents)}`)).toHaveLength(1);
  });
  it("traz o caminho no app das dúvidas de suporte mais comuns", () => {
    const k = knowledgeText();
    for (const s of ["Ajustes > WhatsApp", "Ajustes > Mensagens para o cliente", "Ajustes > Notificações", "Ajustes > Plano"])
      expect(k).toContain(s);
  });
  it("não fala em app novo nem em lançamento", () => {
    expect(knowledgeText()).not.toMatch(/acabamos de|estamos lan[cç]ando|no lan[cç]amento|app novo/i);
  });
  it("cabe no prompt com folga (menos de 30 mil caracteres)", () => {
    expect(knowledgeText().length).toBeLessThan(30_000);
  });
});

describe("brl", () => {
  it("formata centavos e valores redondos", () => {
    expect(brl(3990)).toBe("R$ 39,90");
    expect(brl(39900)).toBe("R$ 399");
    expect(brl(129900)).toBe("R$ 1.299");
  });
});

describe("RULES", () => {
  it("atende suporte sem ver conta e sem pedir segredo", () => {
    expect(RULES).toMatch(/quem já usa a Bubbly/);
    expect(RULES).toMatch(/não vê a conta/);
    expect(RULES).toMatch(/Nunca peça senha/);
  });
});

describe("usageLog", () => {
  it("lê os tokens e zera o que faltar", () => {
    expect(usageLog({ input_tokens: 120, output_tokens: 80, cache_read_input_tokens: 4000 })).toEqual({
      inTokens: 120,
      outTokens: 80,
      cacheRead: 4000,
      cacheWrite: 0,
    });
    expect(usageLog(undefined)).toEqual({ inTokens: 0, outTokens: 0, cacheRead: 0, cacheWrite: 0 });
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
