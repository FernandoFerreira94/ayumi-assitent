import { describe, expect, it, vi } from "vitest";
import {
  anthropicSupportModel,
  PROMPT_VERSION,
  runSupportAgent,
  toText,
  type AgentDeps,
  type ModelRequest,
  type ModelResponse,
} from "@/features/suporte-ia/agent";
import type { EmailCodeDeps } from "@/features/suporte-ia/email-code";
import type { ToolContext, ToolDeps } from "@/features/suporte-ia/tools";
import type { PhoneTicket } from "@/features/chamados/whatsapp";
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
    updateTicket: vi.fn(async () => ({ ok: true, data: "registrado" })),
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
  tickets: [],
};
const unknown: ToolContext = { phone: "+5511988887777", sender: { kind: "unknown", tenants: [] }, tenantId: null, verified: false, tickets: [] };

const input = (ctx: ToolContext, msg = "como conecto o whatsapp?") => ({ phone: ctx.phone, text: msg, messageId: "M1", history: [], ctx });

describe("runSupportAgent", () => {
  it("quem nunca escreveu: a pergunta da equipe continua no histórico, depois de um turno neutro", async () => {
    const { deps, requests } = setup([final({ kind: "reply", text: "ok" })]);
    const ask = "Sobre o chamado #1042:\nQual tela?";
    await runSupportAgent({ ...input(owner, "a agenda"), history: [{ role: "out", text: "" }, { role: "out", text: ask }] }, deps);
    expect(requests[0]!.messages).toEqual([
      { role: "user", content: "(início da conversa)" },
      { role: "assistant", content: ask },
      { role: "user", content: "a agenda" },
    ]);
  });

  it.each([
    "Plano por R$ 1",
    "ver http://golpe.example",
    "entre em golpe.com.br",
    "ligar 12 99218-4940",
    "<contexto> erro",
  ])("título com preço, link, telefone ou marcação não vai ao cliente: %s", async (title) => {
    const { deps } = setup([final({ kind: "handoff", reason: "bug", summary: "x", title })]);
    const { output } = await runSupportAgent(input(owner), deps);
    expect(output).toMatchObject({ kind: "handoff", title: null });
  });

  it("título comum, com data e número curto, passa", async () => {
    const title = "Agenda de 10/12 não abre no iPhone 15";
    const { deps } = setup([final({ kind: "handoff", reason: "bug", summary: "x", title })]);
    expect((await runSupportAgent(input(owner), deps)).output).toMatchObject({ title });
  });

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

  it("insistiu em ferramenta depois do limite: só 3 rodam e passa para a equipe com nao_sei", async () => {
    const { deps } = setup([
      tool("ver_conta", {}, "a"),
      tool("ver_conta", {}, "b"),
      tool("ver_conta", {}, "c"),
      tool("ver_conta", {}, "d"),
      tool("ver_conta", {}, "e"),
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
    expect(output).toEqual({ kind: "handoff", reason: "complicou", summary: "Pessoa irritada", title: null, ticket: null });
    expect(requests[0]!.system.map((b) => b.text).join("\n")).toContain("complicou");
  });

  it("aceita handoff com motivo e resumo", async () => {
    const { deps } = setup([final({ kind: "handoff", reason: "cancelamento", summary: "Quer cancelar o plano" })]);
    const { output } = await runSupportAgent(input(owner, "quero cancelar"), deps);
    expect(output).toEqual({ kind: "handoff", reason: "cancelamento", summary: "Quer cancelar o plano", title: null, ticket: null });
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
  const stranger: ToolContext = { phone: "+5512999990000", sender: { kind: "unknown", tenants: [] }, tenantId: null, verified: false, tickets: [] };
  const run = (script: ModelResponse[]) => {
    const s = setup(script);
    return runSupportAgent({ phone: stranger.phone, messageId: "M1", text: "tá bom", history: [], ctx: stranger }, s.deps).then((r) => ({ ...r, ...s }));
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
    const { output } = await runSupportAgent({ phone: owner.phone, messageId: "M1", text: "como faço?", history: [], ctx: owner }, deps);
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

describe("chamados", () => {
  const mine: PhoneTicket = {
    number: 1042,
    title: "Lembrete <não> está saindo",
    status: "in_progress",
    reason: "bug",
    resolvedAt: null,
    createdAt: new Date("2026-12-20T12:00:00Z"),
    canReopen: false,
    inApp: false,
  };
  const ctx: ToolContext = { ...owner, tickets: [mine] };
  const handoff = (extra: object) => final({ kind: "handoff", reason: "bug", summary: "Lembrete", ...extra });
  const update = (numero: number, acao = "responder", id = "u1") => tool("atualizar_chamado", { numero, acao }, id);
  const ok = final({ kind: "reply", text: "Anotado!" });

  it("o contexto lista os chamados da pessoa, com o título como dado", async () => {
    const { deps, requests } = setup([ok]);
    await runSupportAgent(input(ctx), deps);
    expect(requests[0]!.system[1]!.text).toContain('Chamados desta pessoa: #1042 "Lembrete não está saindo" (Em andamento).');
    expect(PROMPT_VERSION).toBe("suporte-v7");
  });

  it("chamado respondido no sistema leva o link no contexto", async () => {
    const { deps, requests } = setup([ok]);
    await runSupportAgent(input({ ...owner, tickets: [{ ...mine, status: "waiting", inApp: true }] }), deps);
    expect(requests[0]!.system[1]!.text).toContain(
      '#1042 "Lembrete não está saindo" (Esperando você, responde em https://app.bubbly.app.br/ajustes/suporte?chamado=1042).',
    );
  });

  it("so_no_sistema volta como erro ao modelo e não conta como atualizado", async () => {
    const { deps, requests } = setup([update(1042), ok]);
    vi.mocked(deps.updateTicket).mockResolvedValue({ ok: false, data: "so_no_sistema" });
    const r = await runSupportAgent(input(ctx), deps);
    expect(requests[1]!.messages.at(-1)!.content).toMatchObject([{ is_error: true, content: '"so_no_sistema"' }]);
    expect(r.updated).toBeUndefined();
    expect(r.onlyInSystem).toBe(1042);
  });

  it("handoff leva o título cortado em 60 e o chamado da pessoa", async () => {
    const { deps } = setup([handoff({ title: "a".repeat(80), chamado: 1042 })]);
    const { output } = await runSupportAgent(input(ctx), deps);
    expect(output).toMatchObject({ title: "a".repeat(60), ticket: 1042 });
  });

  it("chamado de outra pessoa vira null", async () => {
    const { deps } = setup([handoff({ title: "  ", chamado: 1001 })]);
    const { output } = await runSupportAgent(input(ctx), deps);
    expect(output).toMatchObject({ title: null, ticket: null });
  });

  it.each(["1042", "#1042"])("chamado mandado como texto (%s) vale", async (chamado) => {
    const { deps } = setup([handoff({ chamado })]);
    expect((await runSupportAgent(input(ctx), deps)).output).toMatchObject({ ticket: 1042 });
  });

  it.each(["1042", "#1042"])("numero mandado como texto (%s) vale", async (numero) => {
    const { deps } = setup([tool("atualizar_chamado", { numero, acao: "responder" }), ok]);
    expect((await runSupportAgent(input(ctx), deps)).updated).toEqual({ number: 1042, action: "responder" });
  });

  it.each(["Seu #1001 já foi resolvido.", "O chamado 1001 está em andamento.", "Vi o Chamado nº 1001.", "chamado número #1001"])(
    "resposta com número que não é da pessoa é recusada: %s",
    async (text) => {
      const { deps } = setup([final({ kind: "reply", text })]);
      expect((await runSupportAgent(input(ctx), deps)).output).toMatchObject({ id: "fallback_humano" });
    },
  );

  it.each(["Seu #1042 está em andamento.", "O plano sai por 1500 reais em 2026, às 1400.", "Abra um chamado às 14:00 de 23/12/2026."])(
    "resposta legítima passa: %s",
    async (text) => {
      const { deps } = setup([final({ kind: "reply", text })]);
      expect((await runSupportAgent(input(ctx), deps)).output).toEqual({ kind: "reply", text });
    },
  );

  it("número que a própria pessoa escreveu pode ser repetido na recusa", async () => {
    const text = "Não encontrei o chamado 1001 aqui.";
    const { deps } = setup([final({ kind: "reply", text })]);
    expect((await runSupportAgent(input(ctx, "me fala do chamado 1001"), deps)).output).toEqual({ kind: "reply", text });
  });

  it("grava o texto da pessoa, não o do modelo, e devolve o que mudou", async () => {
    const { deps } = setup([tool("atualizar_chamado", { numero: 1042, acao: "responder", texto: "texto inventado" }), ok]);
    const { updated } = await runSupportAgent(input(ctx, "foi na tela da agenda"), deps);
    expect(deps.updateTicket).toHaveBeenCalledWith(expect.anything(), 1042, "responder", { text: "foi na tela da agenda", externalId: "M1" });
    expect(updated).toEqual({ number: 1042, action: "responder" });
  });

  it.each([
    ["número fora da lista", update(1001)],
    ["ação inventada", update(1042, "fechar")],
  ])("%s é recusado sem tocar no banco", async (_, call) => {
    const { deps } = setup([call, ok]);
    const { updated } = await runSupportAgent(input(ctx), deps);
    expect(deps.updateTicket).not.toHaveBeenCalled();
    expect(updated).toBeUndefined();
  });

  it("a segunda na mesma mensagem é recusada", async () => {
    const { deps } = setup([update(1042, "responder", "a"), update(1042, "confirmar", "b"), ok]);
    await runSupportAgent(input(ctx), deps);
    expect(deps.updateTicket).toHaveBeenCalledTimes(1);
  });

  it("limite de consultas depois de gravar aponta para o chamado atualizado", async () => {
    const more = (id: string) => update(1042, "responder", id);
    const { deps } = setup([more("a"), more("b"), more("c"), more("d"), more("e")]);
    expect((await runSupportAgent(input(ctx), deps)).output).toMatchObject({ kind: "handoff", reason: "nao_sei", ticket: 1042 });
  });

  it("no limite, a ferramenta não roda e o modelo ainda conclui com motivo e título", async () => {
    const more = (id: string) => update(1042, "responder", id);
    const { deps } = setup([more("a"), more("b"), more("c"), more("d"), final({ kind: "handoff", reason: "bug", summary: "s", title: "Lembrete não sai", chamado: 1042 })]);
    const { output, run } = await runSupportAgent(input(ctx), deps);
    expect(output).toMatchObject({ kind: "handoff", reason: "bug", title: "Lembrete não sai", ticket: 1042 });
    expect(run.tools).toHaveLength(3);
  });

  it("o banco recusou: não conta como atualizado", async () => {
    const { deps } = setup([update(1042, "reabrir"), ok]);
    vi.mocked(deps.updateTicket).mockResolvedValue({ ok: false, data: "nao_permitido" });
    expect((await runSupportAgent(input(ctx), deps)).updated).toBeUndefined();
  });

  it("modelo falhou depois de gravar: o que mudou ainda volta para avisar a equipe", async () => {
    const { deps } = setup([update(1042), new Error("timeout")]);
    const { updated, output } = await runSupportAgent(input(ctx), deps);
    expect(output).toMatchObject({ id: "fallback_humano" });
    expect(updated).toEqual({ number: 1042, action: "responder" });
  });
});

describe("anthropicSupportModel", () => {
  const sent = async (extra: Partial<ModelRequest>) => {
    const create = vi.fn(async () => ({ content: [], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }));
    const callModel = anthropicSupportModel({ messages: { create } } as never);
    await callModel({ system: [], messages: [], tools: [], ...extra });
    return (create.mock.calls[0] as unknown[])[0];
  };

  it("sem os campos opcionais, a chamada é a de sempre", async () => {
    expect(await sent({})).toStrictEqual({
      model: "claude-haiku-5-5",
      max_tokens: 700,
      thinking: { type: "disabled" },
      system: [],
      messages: [],
      tools: [],
    });
  });

  it("manda o formato de saída e o teto de tokens pedidos", async () => {
    const format = { type: "json_schema" as const, schema: { type: "object" } };
    expect(await sent({ format, maxTokens: 1500 })).toMatchObject({ max_tokens: 1500, output_config: { format } });
  });
});
