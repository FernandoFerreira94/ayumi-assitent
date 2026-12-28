// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ModelRequest, ModelResponse } from "@/features/ai/haiku";
import { assertTestDatabase } from "../db-guard";
import { fakePort } from "../fake-port";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-13T10:00:00-03:00"); // segunda
const DATE = "2030-05-15";
const PHONE = "+5511911112222";
const later = (s: number) => new Date(NOW.getTime() + s * 1000);
const answer = (text: string): ModelResponse => ({
  content: [{ type: "text", text: JSON.stringify({ kind: "reply", text }) }],
  stop_reason: "end_turn",
  usage: { input_tokens: 100, output_tokens: 20 },
});

d("Agenda automática: entrada, fila e limites (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let inbound: typeof import("@/features/messaging/inbound");
  let loop: typeof import("@/features/agenda-ia/run");
  let T: string, pro: string, cli: string, svc: string;
  let seq = 0;
  const sent: string[] = [];
  const callModel = vi.fn<(req: ModelRequest) => Promise<ModelResponse>>();
  const port = fakePort({ sendText: async (_: string, t: string) => (sent.push(t), { id: `wa-${++seq}` }) });
  const deps = { portFor: async () => port, callModel, act: { afterBooked: vi.fn(async () => {}), change: () => ({ portFor: async () => port, push: null }) } };
  const receive = async (text: string, at = NOW, over: Record<string, unknown> = {}) => {
    const msg = { tenantId: T, externalId: `in-${++seq}`, fromMe: false, phoneDigits: PHONE.slice(1), text, ...over };
    const res = await inbound.handleInbound(msg, { portFor: deps.portFor, push: null, now: at });
    // A mensagem da cliente é gravada com a hora do banco; aqui o relógio é o do teste
    await db`update messages set created_at = ${at} where tenant_id = ${T} and external_id = ${msg.externalId} and direction = 'in'`;
    return res;
  };
  const run = (at = later(9), extra: Partial<import("@/features/agenda-ia/run").RunDeps> = {}) => loop.runDueConversations({ ...deps, ...extra }, at);
  const convo = async () => (await db`select * from ai_conversations where tenant_id = ${T}`)[0];
  const aiOut = () => db`select body from messages where tenant_id = ${T} and kind = 'ai'`;

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 3, onnotice: () => {} });
    inbound = await import("@/features/messaging/inbound");
    loop = await import("@/features/agenda-ia/run");
  });
  afterAll(async () => {
    await db`delete from tenants`;
    await db`delete from platform_ai_agent`;
    await db.end();
  });
  beforeEach(async () => {
    sent.length = 0;
    callModel.mockReset().mockResolvedValue(answer("Temos horário na quarta, sim."));
    await db`delete from tenants`;
    await db`delete from platform_ai_agent`;
    await db`insert into platform_ai_agent (enabled) values (true)`;
    T = (await db`insert into tenants (name, addon_agenda_automatica) values ('Studio Sol', true) returning id`)[0]!.id;
    pro = (await db`insert into professionals (tenant_id, display_name) values (${T}, 'Eu') returning id`)[0]!.id;
    await db`insert into working_hours (tenant_id, professional_id, weekday, opens, closes) values (${T}, ${pro}, 3, '09:00', '18:00')`;
    cli = (await db`insert into clients (tenant_id, name, phone_e164) values (${T}, 'Ana Lima', ${PHONE}) returning id`)[0]!.id;
    svc = (await db`insert into services (tenant_id, name, duration_min, price_cents) values (${T}, 'Limpeza', 60, 12000) returning id`)[0]!.id;
    await db`insert into ai_agent_config (tenant_id, enabled) values (${T}, true)`;
  });

  it("desligada, nada entra na fila", async () => {
    await db`update ai_agent_config set enabled = false where tenant_id = ${T}`;
    await receive("tem horário quarta?");
    expect(await convo()).toBeUndefined();
  });

  it("com a conversa na mão da pessoa, a mensagem segue o caminho de sempre", async () => {
    await db`insert into ai_conversations (tenant_id, phone, client_id, state) values (${T}, ${PHONE}, ${cli}, 'human')`;
    await receive("tem horário quarta?");
    expect((await convo())!.reply_due_at).toBeNull();
  });

  it("três mensagens em 5 s viram uma chamada, com apresentação na primeira resposta", async () => {
    await receive("oi");
    await receive("tem horário", later(2));
    await receive("na quarta?", later(5));
    expect((await run(later(9))).done).toBe(0);
    await run(later(14));
    expect(callModel).toHaveBeenCalledOnce();
    expect(sent).toEqual(["Oi! Sou a Bubbly, assistente virtual de Studio Sol. Temos horário na quarta, sim."]);
    expect(await aiOut()).toHaveLength(1);
    expect((await db`select conversations from ai_usage where tenant_id = ${T}`)[0]!.conversations).toBe(1);
    expect((await convo())!.reply_due_at).toBeNull();
  });

  it("webhook repetido não enfileira de novo", async () => {
    await receive("oi", NOW, { externalId: "x1" });
    await run();
    await receive("oi", later(10), { externalId: "x1" });
    expect((await convo())!.reply_due_at).toBeNull();
  });

  it("a dona escreve durante a chamada: nada é enviado", async () => {
    await receive("tem horário quarta?");
    await run(later(9), { beforeSend: async () => void (await receive("deixa comigo", later(9), { fromMe: true })) });
    expect(sent).toHaveLength(0);
  });

  it("o eco da própria resposta não cala a IA", async () => {
    await receive("tem horário quarta?");
    await run();
    await receive(sent[0]!, later(10), { fromMe: true });
    await receive("e na parte da tarde?", later(20));
    await run(later(30));
    expect(sent).toHaveLength(2);
  });

  it("rodada interrompida volta em 2 min e não responde duas vezes", async () => {
    await receive("tem horário quarta?");
    callModel.mockRejectedValueOnce(new Error("caiu"));
    await run();
    expect(sent).toHaveLength(1);
    await run(later(200));
    expect(sent).toHaveLength(1);
  });

  it("'sim' grava um agendamento sem chamar o modelo", async () => {
    const proposal = { kind: "book", serviceIds: [svc], professionalId: pro, date: DATE, time: "10:00", priceCents: 12000 };
    await receive("sim");
    await db`update ai_conversations set proposal = ${db.json(proposal as never)}, proposal_at = ${NOW} where tenant_id = ${T}`;
    await run();
    expect(callModel).not.toHaveBeenCalled();
    expect(await db`select id from appointments where tenant_id = ${T}`).toHaveLength(1);
    expect(deps.act.afterBooked).toHaveBeenCalledOnce();
  });

  it("recuo derruba a proposta: nem o modelo nem um 'ok' depois gravam", async () => {
    const proposal = { kind: "book", serviceIds: [svc], professionalId: pro, date: DATE, time: "10:00", priceCents: 12000 };
    await db`insert into ai_conversations (tenant_id, phone, client_id, proposal, proposal_at) values (${T}, ${PHONE}, ${cli}, ${db.json(proposal as never)}, ${later(-60)})`;
    callModel.mockResolvedValueOnce({ content: [{ type: "tool_use", id: "t1", name: "aceitar_proposta", input: {} }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } });
    await receive("ai mas espera, não marca ainda");
    await run();
    expect((await convo())!.proposal).toBeNull();
    await receive("ok", later(20));
    await run(later(30));
    expect(await db`select 1 from appointments where tenant_id = ${T}`).toHaveLength(0);
  });
  it("o 'sim' à proposta não confirma presença em outro horário com lembrete em aberto", async () => {
    const [other] = await db`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status, reminder_sent_at)
      values (${T}, ${cli}, ${svc}, ${pro}, ${`${DATE}T15:00:00-03:00`}, ${`${DATE}T16:00:00-03:00`}, 12000, 'pending_confirmation', ${later(-600)}) returning id`;
    const proposal = { kind: "book", serviceIds: [svc], professionalId: pro, date: DATE, time: "10:00", priceCents: 12000 };
    await db`insert into ai_conversations (tenant_id, phone, client_id, proposal, proposal_at) values (${T}, ${PHONE}, ${cli}, ${db.json(proposal as never)}, ${later(-60)})`;
    await db`insert into messages (tenant_id, client_id, direction, kind, body, created_at) values (${T}, ${cli}, 'out', 'ai', 'Posso confirmar?', ${later(-60)})`;
    await receive("sim");
    await run();
    expect((await db`select status, reply_at from appointments where id = ${other!.id}`)[0]).toMatchObject({ status: "pending_confirmation", reply_at: null });
    expect(await db`select id from appointments where tenant_id = ${T}`).toHaveLength(2);
  });

  it.each([
    ["21ª resposta na hora", async () => {
      for (let i = 0; i < 20; i++)
        await db`insert into messages (tenant_id, client_id, direction, kind, body, created_at) values (${T}, ${cli}, 'out', 'ai', ${"r" + i}, ${later(-60)})`;
    }],
    ["31ª leitura no dia", async () => {
      const [c] = await db`select id from ai_conversations where tenant_id = ${T}`;
      for (let i = 0; i < 30; i++)
        await db`insert into ai_runs (tenant_id, conversation_id, output, model, prompt_version, created_at) values (${T}, ${c!.id}, 'reply', 'm', 'v', ${NOW})`;
    }],
    ["orçamento estourado", async () => {
      await db`insert into ai_runs (tenant_id, output, model, prompt_version, cost_micros, created_at) values (${T}, 'reply', 'm', 'v', 900000, ${NOW})`;
    }],
    ["151ª conversa do mês", async () => {
      await db`insert into ai_usage (tenant_id, month, conversations) values (${T}, '2030-05-01', 150)`;
    }],
  ])("%s: não responde", async (_name, fill) => {
    await receive("tem horário quarta?");
    await fill();
    await run();
    expect(sent).toHaveLength(0);
  });

  it("cliente com SAIR que pede horário recebe resposta", async () => {
    await db`update clients set opted_out_at = now() where id = ${cli}`;
    await receive("tem horário quarta?");
    await run();
    expect(sent).toHaveLength(1);
  });

  it("não cadastrado: desligado nada é guardado; ligado, conversa por 30 dias sem ficha", async () => {
    const other = { phoneDigits: "5511933334444" };
    await receive("oi", NOW, other);
    expect(await db`select id from ai_guest_messages where tenant_id = ${T}`).toHaveLength(0);
    await db`update ai_agent_config set guests_on = true where tenant_id = ${T}`;
    await receive("tem horário quarta?", NOW, other);
    await run();
    const rows = await db`select direction from ai_guest_messages where tenant_id = ${T} order by created_at`;
    expect(rows.map((r) => r.direction)).toEqual(["in", "out"]);
    expect(await db`select id from clients where tenant_id = ${T}`).toHaveLength(1);
  });

  it("falha do modelo duas vezes: avisa uma vez e passa para a pessoa", async () => {
    callModel.mockRejectedValue(new Error("fora"));
    await receive("tem horário quarta?");
    await run();
    expect(sent[0]).toContain("Já te respondem por aqui.");
    expect((await convo())!.state).toBe("human");
  });

  it("o registro não leva telefone nem texto", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    callModel.mockRejectedValue(new Error("segredo do cliente"));
    await receive("meu texto particular");
    await run(later(9), { portFor: async () => null });
    const out = JSON.stringify([log.mock.calls, warn.mock.calls, error.mock.calls]);
    expect(out).not.toContain("911112222");
    expect(out).not.toContain("particular");
    log.mockRestore();
    warn.mockRestore();
    error.mockRestore();
  });
});
