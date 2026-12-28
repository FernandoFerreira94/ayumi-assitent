// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ModelRequest, ModelResponse } from "@/features/ai/haiku";
import { addDays, todayStr } from "@/lib/dates";
import { assertTestDatabase } from "../db-guard";
import { fakePort } from "../fake-port";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const PHONE = "+5511911112222";
const DATE = addDays(todayStr(), 3);

const h = vi.hoisted(() => ({
  me: { ok: true, tenantId: "", userId: "u-agconv", role: "owner" as "owner" | "professional", professionalId: null as string | null },
  sent: [] as string[],
  model: vi.fn(),
}));
vi.mock("@/lib/writable", () => ({ writableOrReadOnly: async () => h.me }));
vi.mock("@/lib/tenant", async (original) => ({ ...(await original<object>()), requireTenant: async () => h.me }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/messaging/provider", async (original) => ({ ...(await original<object>()), messagingForTenant: async () => port }));
vi.mock("@/features/ai/haiku", async (original) => ({ ...(await original<object>()), haikuModel: () => h.model }));

const port = fakePort({ sendText: async (_: string, t: string) => (h.sent.push(t), { id: `app-${h.sent.length}` }) });
const usage = { input_tokens: 100, output_tokens: 20 };
const says = (text: string): ModelResponse => ({ content: [{ type: "text", text: JSON.stringify({ kind: "reply", text }) }], stop_reason: "end_turn", usage });
const proposes = (hora: string): ModelResponse => ({
  content: [{ type: "tool_use", id: "t1", name: "propor_agendamento", input: { servicos: [1], data: DATE, hora, nome: "Bia" } }],
  stop_reason: "tool_use",
  usage,
});

d("Agenda automática: assumir, devolver e testar (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let conv: typeof import("@/features/agenda-ia/conversation-actions");
  let test: typeof import("@/features/agenda-ia/test-actions");
  let chat: typeof import("@/features/messaging/actions");
  let inbound: typeof import("@/features/messaging/inbound");
  let loop: typeof import("@/features/agenda-ia/run");
  let view: typeof import("@/features/agenda-ia/view");
  let T: string, pro: string, cli: string, svc: string;
  let seq = 0;

  const runDeps = { portFor: async () => port, callModel: h.model as (r: ModelRequest) => Promise<ModelResponse> };
  const receive = (text: string, now = new Date()) =>
    inbound.handleInbound({ tenantId: T, externalId: `c-${++seq}`, fromMe: false, phoneDigits: PHONE.slice(1), text }, { portFor: runDeps.portFor, push: null, now });
  const run = (extra = {}) => loop.runDueConversations({ ...runDeps, ...extra }, new Date(Date.now() + 9_000));
  const convo = async () => (await db`select * from ai_conversations where tenant_id = ${T}`)[0];
  const ask = (text: string, pending: import("@/features/agenda-ia/proposal").Proposal | null = null) => test.testAgentAction({ history: [], text, pending });

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 3, onnotice: () => {} });
    conv = await import("@/features/agenda-ia/conversation-actions");
    test = await import("@/features/agenda-ia/test-actions");
    chat = await import("@/features/messaging/actions");
    inbound = await import("@/features/messaging/inbound");
    loop = await import("@/features/agenda-ia/run");
    view = await import("@/features/agenda-ia/view");
  });
  afterAll(async () => {
    await db`delete from tenants`;
    await db`delete from platform_ai_agent`;
    await db.end();
  });
  beforeEach(async () => {
    h.sent.length = 0;
    h.model.mockReset().mockResolvedValue(says("Temos horário, sim."));
    await db`delete from tenants`;
    await db`delete from platform_ai_agent`;
    await db`insert into platform_ai_agent (enabled) values (true)`;
    T = (await db`insert into tenants (name, addon_agenda_automatica, whatsapp_instance) values ('Studio Sol', true, 'agconv') returning id`)[0]!.id;
    pro = (await db`insert into professionals (tenant_id, display_name) values (${T}, 'Eu') returning id`)[0]!.id;
    for (let w = 0; w < 7; w++) await db`insert into working_hours (tenant_id, professional_id, weekday, opens, closes) values (${T}, ${pro}, ${w}, '09:00', '18:00')`;
    cli = (await db`insert into clients (tenant_id, name, phone_e164) values (${T}, 'Ana Lima', ${PHONE}) returning id`)[0]!.id;
    svc = (await db`insert into services (tenant_id, name, duration_min, price_cents) values (${T}, 'Limpeza', 60, 12000) returning id`)[0]!.id;
    await db`insert into ai_agent_config (tenant_id, enabled) values (${T}, true)`;
    Object.assign(h.me, { tenantId: T, role: "owner", professionalId: null });
  });

  it("assumir durante a chamada do modelo impede o envio", async () => {
    await receive("tem horário?");
    await run({ beforeSend: async () => void (await conv.takeOverAction(cli)) });
    expect(h.model).toHaveBeenCalledOnce();
    expect(h.sent).toHaveLength(0);
    expect(await convo()).toMatchObject({ state: "human", proposal: null, reply_due_at: null });
  });

  it("devolver volta a responder mesmo com mensagem da pessoa há 1 h", async () => {
    await db`insert into messages (tenant_id, client_id, direction, kind, body, created_at) values (${T}, ${cli}, 'out', 'phone', 'oi, sou eu', now() - interval '1 hour')`;
    await db`insert into ai_conversations (tenant_id, phone, client_id, state, owner_wrote_at, misses, audios) values (${T}, ${PHONE}, ${cli}, 'human', now() - interval '1 hour', 1, 2)`;
    expect(await conv.giveBackAction(cli)).toEqual({ ok: true });
    expect(await convo()).toMatchObject({ state: "ai", misses: 0, audios: 0 });
    await receive("tem horário?");
    await run();
    expect(h.sent).toHaveLength(1);
  });

  it("escrever pelo app assume; a conversa mostra quem atende", async () => {
    const attending = async () => {
      const r = await chat.loadConversation(cli);
      return r.ok ? r.data.attending : r.code;
    };
    expect(await attending()).toBe("ai");
    expect(await chat.sendClientMessage(cli, "Oi, sou eu")).toEqual({ ok: true });
    expect((await convo())!.state).toBe("human");
    expect(await attending()).toBe("human");
    await conv.giveBackAction(cli);
    expect(await attending()).toBe("ai");
    await db`update ai_agent_config set enabled = false where tenant_id = ${T}`;
    expect(await attending()).toBeNull();
  });

  it("com a IA desligada, escrever pelo app não cria conversa da IA", async () => {
    await db`update ai_agent_config set enabled = false where tenant_id = ${T}`;
    await chat.sendClientMessage(cli, "Oi");
    expect(await convo()).toBeUndefined();
  });

  it("profissional sem acesso ao cliente e cliente de outra conta são recusados", async () => {
    Object.assign(h.me, { role: "professional", professionalId: pro });
    expect(await conv.takeOverAction(cli)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await conv.giveBackAction(cli)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await ask("oi")).toMatchObject({ ok: false, code: "FORBIDDEN" });
    const [o] = await db`insert into tenants (name) values ('Outra') returning id`;
    const [c] = await db`insert into clients (tenant_id, name, phone_e164) values (${o!.id}, 'X', '+5511900001111') returning id`;
    h.me.role = "owner";
    expect(await conv.takeOverAction(c!.id)).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });

  it("o teste propõe e confirma sem gravar nem enviar, com a IA desligada na conta", async () => {
    await db`update ai_agent_config set enabled = false where tenant_id = ${T}`;
    const counts = async () =>
      (await db`select (select count(*)::int from appointments) a, (select count(*)::int from clients) c, (select count(*)::int from messages) m,
        (select count(*)::int from ai_usage) u, (select count(*)::int from ai_conversations) v, (select count(*)::int from ai_guest_messages) g`)[0];
    const before = await counts();
    h.model.mockResolvedValueOnce(proposes("10:00"));
    const first = await ask("quero limpeza");
    if (!first.ok) throw new Error(first.code);
    expect(first.data.text).toContain("Posso confirmar?");
    expect(first.data.pending).toMatchObject({ kind: "book", date: DATE, time: "10:00" });
    const yes = await test.testAgentAction({ history: [{ role: "in", text: "quero" }, { role: "out", text: first.data.text }], text: "sim", pending: first.data.pending });
    expect(yes).toEqual({ ok: true, data: { text: "No WhatsApp, este horário seria marcado agora.", pending: null } });
    expect(await counts()).toEqual(before);
    expect(h.sent).toHaveLength(0);
    const runs = await db`select is_test, conversation_id from ai_runs where tenant_id = ${T}`;
    expect(runs).toHaveLength(2);
    expect(runs.every((r) => r.is_test && r.conversation_id === null)).toBe(true);
  });

  it("proposta adulterada (serviço de outra conta, preço, horário de cliente) não vale", async () => {
    const [o] = await db`insert into tenants (name) values ('Outra') returning id`;
    const [s] = await db`insert into services (tenant_id, name, duration_min, price_cents) values (${o!.id}, 'Corte', 60, 100) returning id`;
    const good = { kind: "book" as const, serviceIds: [svc], professionalId: pro, date: DATE, time: "10:00", priceCents: 12000, name: "Bia" };
    const move = { kind: "cancel" as const, appointmentId: svc, from: new Date().toISOString() };
    for (const bad of [{ ...good, serviceIds: [s!.id as string] }, { ...good, priceCents: 1 }, move]) {
      const r = await ask("sim", bad);
      if (!r.ok) throw new Error(r.code);
      expect(r.data.text).not.toContain("seria marcado");
      expect(r.data.pending).toBeNull();
    }
    const r = await ask("sim", good);
    expect(r.ok && r.data.text).toContain("seria marcado");
  });

  it("a 31ª mensagem de teste do dia é recusada", async () => {
    await db`insert into ai_runs (tenant_id, is_test, output, tools, input_tokens, output_tokens, cache_read_tokens, cost_micros, latency_ms, model, prompt_version)
      select ${T}, true, 'reply', '{}', 0, 0, 0, 0, 0, 'm', '1' from generate_series(1, 29)`;
    expect((await ask("oi")).ok).toBe(true);
    expect(await ask("oi")).toMatchObject({ ok: false, code: "RATE_LIMITED" });
    expect(h.model).toHaveBeenCalledOnce();
  });

  it("chave geral desligada ou conta sem liberação não testam", async () => {
    await db`update platform_ai_agent set enabled = false`;
    expect(await ask("oi")).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
    await db`update platform_ai_agent set enabled = true`;
    await db`update tenants set addon_agenda_automatica = false where id = ${T}`;
    expect(await ask("oi")).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
    expect(h.model).not.toHaveBeenCalled();
  });

  it("lista só quem não é cliente, foi passado para a pessoa e segue sem resposta", async () => {
    await db`update ai_agent_config set guests_on = true where tenant_id = ${T}`;
    await db`insert into ai_conversations (tenant_id, phone, client_id, state, last_in_at, owner_wrote_at) values
      (${T}, '+5511933334444', null, 'human', now(), null),
      (${T}, '+5511933335555', null, 'ai', now(), null),
      (${T}, '+5511933336666', null, 'human', now() - interval '1 hour', now()),
      (${T}, ${PHONE}, ${cli}, 'human', now(), null)`;
    const v = await view.loadAgentView(T);
    expect(v.guests.map((g) => [g.phone, g.waUrl])).toEqual([["(11) 93333-4444", "https://wa.me/5511933334444"]]);
    await db`update ai_agent_config set guests_on = false where tenant_id = ${T}`;
    expect((await view.loadAgentView(T)).guests).toEqual([]);
  });
});
