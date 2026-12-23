import { describe, expect, it, vi } from "vitest";
import {
  PROMPT_VERSION,
  runSupportAgent,
  toText,
  type AgentDeps,
  type ModelRequest,
  type ModelResponse,
} from "@/features/suporte-ia/agent";
import type { EmailCodeDeps } from "@/features/suporte-ia/email-code";
import type { ToolContext, ToolDeps } from "@/features/suporte-ia/tools";
import { renderTemplate } from "@/features/suporte-ia/templates";

const usage = { input_tokens: 1000, output_tokens: 50, cache_read_input_tokens: 2000, cache_creation_input_tokens: 0 };

const text = (t: string): ModelResponse => ({ content: [{ type: "text", text: t }], usage });
const final = (o: unknown) => text(JSON.stringify(o));
const tool = (name: string, input: unknown = {}, id = `t_${name}`): ModelResponse => ({
  content: [{ type: "tool_use", id, name, input }],
  usage,
});

function toolDeps(): ToolDeps {
  return {
    account: vi.fn(async () => ({
      plan: "Simples",
      status: "ativa" as const,
      trialDaysLeft: null,
      nextPayment: null,
      whatsappConnected: true,
      staffCount: 1,
    })),
    payments: vi.fn(async () => []),
    sendAppLink: vi.fn(async () => true),
    sendPasswordReset: vi.fn(async () => true),
    sendConnectLink: vi.fn(async () => true),
  };
}

function emailDeps(tenantByEmail: string | null): EmailCodeDeps {
  return {
    findTenantByEmail: vi.fn(async () => tenantByEmail),
    sendEmail: vi.fn(async () => true),
    linkContact: vi.fn(async () => {}),
    codes: {
      get: vi.fn(async () => null),
      put: vi.fn(async () => {}),
      addAttempt: vi.fn(async () => 1),
      remove: vi.fn(async () => {}),
    },
    now: () => new Date("2026-12-21T12:00:00Z"),
    random: () => "123456",
  };
}

/** Modelo falso: devolve as respostas roteirizadas em ordem e guarda cada pedido. */
function setup(script: (ModelResponse | Error)[], opts: { email?: string | null } = {}) {
  const requests: ModelRequest[] = [];
  const queue = [...script];
  const deps: AgentDeps = {
    callModel: vi.fn(async (req: ModelRequest) => {
      requests.push(structuredClone(req));
      const next = queue.shift();
      if (!next) throw new Error("script acabou");
      if (next instanceof Error) throw next;
      return next;
    }),
    tools: toolDeps(),
    emailCode: emailDeps(opts.email ?? null),
    setContactTenant: vi.fn(async () => {}),
    logRun: vi.fn(async () => {}),
    now: () => new Date("2026-12-21T12:00:00Z"),
  };
  return { deps, requests };
}

const owner: ToolContext = {
  phone: "+5512992184940",
  sender: { kind: "owner", tenants: [{ id: "t1", name: "Studio Bella" }] },
  tenantId: "t1",
  verified: false,
};
const unknown: ToolContext = { phone: "+5511988887777", sender: { kind: "unknown", tenants: [] }, tenantId: null, verified: false };

const input = (ctx: ToolContext, msg = "como conecto o whatsapp?") => ({ phone: ctx.phone, text: msg, history: [], ctx });

describe("runSupportAgent", () => {
  it("abre a ficha e responde com texto", async () => {
    const { deps, requests } = setup([tool("abrir_ficha", { ids: ["login-senha"] }), final({ kind: "reply", text: "Abra Ajustes 😊" })]);
    const { output, run } = await runSupportAgent(input(owner), deps);
    expect(output).toEqual({ kind: "reply", text: "Abra Ajustes 😊" });
    expect(run.tools).toEqual(["abrir_ficha"]);
    expect(run.output).toBe("reply");
    // O resultado da ferramenta volta ao modelo como tool_result do mesmo id
    const last = requests[1]!.messages.at(-1)!;
    expect(JSON.stringify(last)).toContain("t_abrir_ficha");
    expect(JSON.stringify(last)).toContain("Esqueci minha senha");
  });

  it("para na 3ª ferramenta e passa para a equipe com nao_sei", async () => {
    const { deps } = setup([
      tool("ver_conta", {}, "a"),
      tool("ver_conta", {}, "b"),
      tool("ver_conta", {}, "c"),
      tool("ver_conta", {}, "d"),
      final({ kind: "reply", text: "não deveria chegar" }),
    ]);
    const { output, run } = await runSupportAgent(input(owner), deps);
    expect(output).toMatchObject({ kind: "handoff", reason: "nao_sei" });
    expect(run.tools).toHaveLength(3);
    expect(deps.tools.account).toHaveBeenCalledTimes(3);
    expect(run.output).toBe("handoff");
  });

  it("texto solto, sem JSON, é a resposta (o modelo nem sempre segue o formato)", async () => {
    const { deps } = setup([text("Oi! Estou bem sim, e você?")]);
    const { output, run } = await runSupportAgent(input(owner, "oie tudo bem?"), deps);
    expect(output).toEqual({ kind: "reply", text: "Oi! Estou bem sim, e você?" });
    expect(run.output).toBe("reply");
  });

  it.each([
    ["template inexistente", final({ kind: "template", id: "nao_existe", fields: {} })],
    ["JSON quebrado", text('{"kind":"reply","text":')],
    ["sem texto nenhum", text("   ")],
    ["template de uso interno", final({ kind: "template", id: "passei_para_equipe", fields: {} })],
    ["handoff com motivo inventado", final({ kind: "handoff", reason: "outro", summary: "x" })],
  ])("%s vira fallback_humano", async (_, res) => {
    const { deps } = setup([res]);
    const { output, run } = await runSupportAgent(input(owner), deps);
    expect(output).toEqual({ kind: "template", id: "fallback_humano", fields: {} });
    expect(run.output).toBe("fallback");
  });

  it("erro ou timeout do modelo vira fallback_humano", async () => {
    const { deps } = setup([new Error("timeout")]);
    const { output, run } = await runSupportAgent(input(owner), deps);
    expect(output).toEqual({ kind: "template", id: "fallback_humano", fields: {} });
    expect(run.output).toBe("fallback");
  });

  it("aceita template válido com campos", async () => {
    const { deps } = setup([final({ kind: "template", id: "qual_estudio", fields: { opcoes: "Bella ou Lu" } })]);
    const { output } = await runSupportAgent(input(owner, "oi"), deps);
    expect(toText(output)).toContain("Bella ou Lu");
  });

  it("aceita o motivo complicou e o prompt o descreve", async () => {
    const { deps, requests } = setup([final({ kind: "handoff", reason: "complicou", summary: "Pessoa irritada" })]);
    const { output } = await runSupportAgent(input(owner, "já é a terceira vez que pergunto"), deps);
    expect(output).toEqual({ kind: "handoff", reason: "complicou", summary: "Pessoa irritada" });
    expect(requests[0]!.system.map((b) => b.text).join("\n")).toContain("complicou");
  });

  it("aceita handoff com motivo e resumo", async () => {
    const { deps } = setup([final({ kind: "handoff", reason: "cancelamento", summary: "Quer cancelar o plano" })]);
    const { output } = await runSupportAgent(input(owner, "quero cancelar"), deps);
    expect(output).toEqual({ kind: "handoff", reason: "cancelamento", summary: "Quer cancelar o plano" });
    expect(toText(output)).toBe(renderTemplate("passei_para_equipe", {}));
  });

  it("com dois estúdios e sem escolha, o prompt traz os dois nomes e manda perguntar", async () => {
    const ctx: ToolContext = {
      ...owner,
      sender: { kind: "owner", tenants: [{ id: "t1", name: "Studio Bella" }, { id: "t2", name: "Espaço Lu" }] },
      tenantId: null,
    };
    const { deps, requests } = setup([final({ kind: "template", id: "qual_estudio", fields: { opcoes: "Studio Bella ou Espaço Lu" } })]);
    await runSupportAgent(input(ctx), deps);
    const system = requests[0]!.system.map((b) => b.text).join("\n");
    expect(system).toContain("Studio Bella");
    expect(system).toContain("Espaço Lu");
    expect(system).toContain("qual_estudio");
  });

  it("escolher_estudio só aceita um dos estúdios da pessoa e grava no contato", async () => {
    const ctx: ToolContext = {
      ...owner,
      sender: { kind: "owner", tenants: [{ id: "t1", name: "Studio Bella" }, { id: "t2", name: "Espaço Lu" }] },
      tenantId: null,
    };
    const { deps } = setup([tool("escolher_estudio", { opcao: 2 }), tool("ver_conta"), final({ kind: "reply", text: "Seu plano é o Simples." })]);
    await runSupportAgent(input(ctx, "é o Espaço Lu, qual meu plano?"), deps);
    expect(deps.setContactTenant).toHaveBeenCalledWith(ctx.phone, "t2");
    expect(deps.tools.account).toHaveBeenCalledWith("t2");

    const bad = setup([tool("escolher_estudio", { opcao: 9 }), final({ kind: "reply", text: "ok" })]);
    await runSupportAgent(input(ctx), bad.deps);
    expect(bad.deps.setContactTenant).not.toHaveBeenCalled();
  });

  it("desconhecido com e-mail inexistente recebe o mesmo retorno e o mesmo texto do e-mail existente", async () => {
    const script = () => [
      tool("iniciar_vinculo_email", { email: "carla@exemplo.com" }),
      final({ kind: "template", id: "codigo_enviado", fields: {} }),
    ];
    const missing = setup(script(), { email: null });
    const found = setup(script(), { email: "t9" });
    const a = await runSupportAgent(input(unknown, "carla@exemplo.com"), missing.deps);
    const b = await runSupportAgent(input(unknown, "carla@exemplo.com"), found.deps);
    expect(toText(a.output)).toBe(toText(b.output));
    expect(JSON.stringify(missing.requests[1]!.messages.at(-1))).toBe(JSON.stringify(found.requests[1]!.messages.at(-1)));
    expect(found.deps.emailCode.sendEmail).toHaveBeenCalled();
    expect(missing.deps.emailCode.sendEmail).not.toHaveBeenCalled();
  });

  it("código certo vincula o número e libera as ferramentas de conta na mesma mensagem", async () => {
    const { deps } = setup([tool("confirmar_codigo", { codigo: "123456" }), tool("ver_conta"), final({ kind: "reply", text: "Pronto!" })], {
      email: "t9",
    });
    const hash = (await import("@/features/suporte-ia/email-code")).hashCode(unknown.phone, "123456");
    deps.emailCode.codes.get = vi.fn(async () => ({
      email: "carla@exemplo.com",
      codeHash: hash,
      expiresAt: new Date("2026-12-21T12:05:00Z"),
      attempts: 0,
    }));
    await runSupportAgent(input(unknown, "123456"), deps);
    expect(deps.emailCode.linkContact).toHaveBeenCalledWith(unknown.phone, "t9");
    expect(deps.tools.account).toHaveBeenCalledWith("t9");
  });

  it.each(["123456", " 123 456 "])("mensagem com o código (%s) não dispara outro código de e-mail", async (msg) => {
    const { deps, requests } = setup(
      [tool("iniciar_vinculo_email", { email: "carla@exemplo.com" }), final({ kind: "template", id: "codigo_errado", fields: {} })],
      { email: "t9" },
    );
    await runSupportAgent(input(unknown, msg), deps);
    expect(deps.emailCode.sendEmail).not.toHaveBeenCalled();
    expect(deps.emailCode.codes.put).not.toHaveBeenCalled();
    expect(JSON.stringify(requests[1]!.messages.at(-1))).toContain("use_confirmar_codigo");
  });

  describe("escolha do estúdio", () => {
    const two: ToolContext = {
      ...owner,
      tenantId: null,
      sender: { kind: "owner", tenants: [{ id: "t1", name: "Studio Lia" }, { id: "t2", name: "Espaço Bia" }] },
    };
    const run = async (text: string, history: { role: "in" | "out"; text: string }[] = []) => {
      const { deps } = setup([tool("escolher_estudio", { opcao: 2 }), final({ kind: "reply", text: "ok" })]);
      await runSupportAgent({ ...input(two, text), history }, deps);
      return deps.setContactTenant;
    };

    it("a IA não escolhe sozinha quando a pessoa não disse qual", async () => {
      expect(await run("quando vence meu plano?")).not.toHaveBeenCalled();
    });

    it("vale quando a pessoa já cita o estúdio na mensagem", async () => {
      expect(await run("quando vence o plano do espaco bia?")).toHaveBeenCalledWith(two.phone, "t2");
    });

    it("vale quando responde à pergunta de qual estúdio", async () => {
      expect(await run("o segundo", [{ role: "out", text: "Studio Lia, Espaço Bia. De qual deles?" }])).toHaveBeenCalledWith(two.phone, "t2");
    });
  });

  it("ferramentas de vínculo não servem para quem já foi identificado", async () => {
    const { deps } = setup([tool("iniciar_vinculo_email", { email: "x@y.com" }), final({ kind: "reply", text: "ok" })]);
    await runSupportAgent(input(owner), deps);
    expect(deps.emailCode.findTenantByEmail).not.toHaveBeenCalled();
  });

  it("preço em reais enquanto os planos estão pendentes passa por sanitizeOutput", async () => {
    const { deps } = setup([final({ kind: "reply", text: "Custa R$ 49 por mês" })]);
    const { output } = await runSupportAgent(input(unknown, "quanto custa?"), deps);
    expect(output.kind).toBe("reply");
    expect(toText(output)).not.toMatch(/R\$\s?\d/);
  });

  describe("valor da conta da própria pessoa", () => {
    const paid = async (text: string) => {
      const { deps } = setup([tool("ver_pagamentos"), final({ kind: "reply", text })]);
      vi.mocked(deps.tools.payments).mockResolvedValue([
        { date: "2026-12-10", amountCents: 3990, status: "pago", method: "cartao" },
        { date: "2026-11-10", amountCents: 123400, status: "pago", method: "pix" },
      ]);
      return toText((await runSupportAgent(input(owner, "meu pagamento caiu?"), deps)).output);
    };

    it.each(["Caiu sim! R$ 39,90 no dia 10/12 😊", "Foram R$ 39,90 e R$ 1.234,00.", "Foram R$\u00a01.234 no Pix."])("sai: %s", async (text) => {
      expect(await paid(text)).toBe(text);
    });

    it("um valor que a consulta não trouxe bloqueia a resposta", async () => {
      expect(await paid("Caiu R$ 39,90. O anual sai por R$ 299,00.")).not.toMatch(/R\$/);
    });
  });

  it("corta reply em 900 caracteres", async () => {
    const { deps } = setup([final({ kind: "reply", text: "a".repeat(1200) })]);
    const { output } = await runSupportAgent(input(owner), deps);
    expect(toText(output).length).toBeLessThanOrEqual(900);
  });

  it("logRun recebe tokens, custo e versão do prompt, sem o texto da mensagem", async () => {
    const { deps } = setup([tool("abrir_ficha", { ids: ["login-senha"] }), final({ kind: "reply", text: "Resposta" })]);
    await runSupportAgent(input(owner, "segredo da mensagem"), deps);
    const run = vi.mocked(deps.logRun).mock.calls[0]![0];
    expect(run).toMatchObject({
      phone: owner.phone,
      tenantId: "t1",
      output: "reply",
      tools: ["abrir_ficha"],
      inputTokens: 2000,
      outputTokens: 100,
      cacheReadTokens: 4000,
      promptVersion: PROMPT_VERSION,
    });
    // 2000×0,10 + 4000×0,01 + 100×0,50 = 290 micro-dólares
    expect(run.costMicros).toBe(290);
    expect(typeof run.latencyMs).toBe("number");
    expect(JSON.stringify(run)).not.toContain("segredo");
    expect(JSON.stringify(run)).not.toContain("Resposta");
  });

  it("falha ao gravar o registro não derruba a resposta", async () => {
    const { deps } = setup([final({ kind: "reply", text: "Oi" })]);
    deps.logRun = vi.fn(async () => {
      throw new Error("db fora");
    });
    const { output } = await runSupportAgent(input(owner), deps);
    expect(output).toEqual({ kind: "reply", text: "Oi" });
  });

  it("o histórico enviado tem no máximo as 10 últimas mensagens e começa pela pessoa", async () => {
    const history = Array.from({ length: 15 }, (_, i) => ({ role: i % 2 ? ("out" as const) : ("in" as const), text: `m${i}` }));
    const { deps, requests } = setup([final({ kind: "reply", text: "ok" })]);
    await runSupportAgent({ ...input(owner), history }, deps);
    const msgs = requests[0]!.messages;
    expect(msgs[0]!.role).toBe("user");
    expect(JSON.stringify(msgs)).not.toContain('"m4"');
    expect(JSON.stringify(msgs)).toContain("m14");
  });
});

describe("links", () => {
  const stranger: ToolContext = { phone: "+5512999990000", sender: { kind: "unknown", tenants: [] }, tenantId: null, verified: false };
  const run = (script: ModelResponse[]) => {
    const s = setup(script);
    return runSupportAgent({ phone: stranger.phone, text: "tá bom", history: [], ctx: stranger }, s.deps).then((r) => ({ ...r, ...s }));
  };

  it("as instruções trazem o índice do guia e mandam abrir a ficha", async () => {
    const { requests } = await run([final({ kind: "reply", text: "Oi!" })]);
    const rules = requests[0].system[0].text;
    expect(rules).toContain("- criar-conta:");
    expect(rules).toContain("abrir_ficha");
    expect(rules).not.toContain("buscar_ajuda");
    expect(rules).not.toContain("Como criar a conta");
  });
  it("as instruções trazem o site e o cadastro", async () => {
    const { requests } = await run([final({ kind: "reply", text: "Oi!" })]);
    expect(requests[0].system[0].text).toContain("https://bubbly.app.br ");
    expect(requests[0].system[0].text).toContain("https://app.bubbly.app.br/login");
  });
  it("promessa de link sem endereço sai com o endereço", async () => {
    const { output } = await run([final({ kind: "reply", text: "Você pode criar sua conta pelo link de cadastro." })]);
    expect(toText(output)).toContain("https://app.bubbly.app.br/login");
  });
  it("ferramenta já mandou o link: não repete na resposta", async () => {
    const { output } = await run([tool("reenviar_link_app"), final({ kind: "reply", text: "Mandei o link do app!" })]);
    expect(toText(output)).toBe("Mandei o link do app!");
  });
});

describe("resposta longa", () => {
  const reply = async (textOut: string) => {
    const { deps } = setup([final({ kind: "reply", text: textOut })]);
    const { output } = await runSupportAgent({ phone: owner.phone, text: "como faço?", history: [], ctx: owner }, deps);
    return toText(output);
  };
  it("corta no fim de um passo, nunca no meio", async () => {
    const steps = Array.from({ length: 12 }, (_, i) => `${i + 1}. ${"passo ".repeat(18).trim()}.`);
    const lines = (await reply(steps.join("\n"))).split("\n");
    expect(lines.length).toBeGreaterThan(5);
    expect(lines).toEqual(steps.slice(0, lines.length));
  });
  it("não deixa endereço pela metade", async () => {
    const out = await reply(`${"palavra ".repeat(110)}https://app.bubbly.app.br/ajustes/whatsapp`);
    expect(out).not.toContain("http");
  });
});
