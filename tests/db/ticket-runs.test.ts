// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";
import { DiagnoseError, TICKET_PROMPT_VERSION } from "@/features/chamados/agente/diagnose";
import type { RunDeps } from "@/features/chamados/agente/runs";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("fila das investigações (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let mod: typeof import("@/features/chamados/agente/runs");
  let contact: typeof import("@/features/support/contact");
  let A = "";

  const start = new Date("2026-12-24T12:00:00Z");
  const since = new Date("2026-12-20T00:00:00Z");
  const at = (seconds: number) => new Date(start.getTime() + seconds * 1000);
  const usage = { inputTokens: 100, outputTokens: 20, cacheReadTokens: 5, costMicros: 200, latencyMs: 900 };
  const output = {
    diagnosis: { result: "resolvido" as const, cause: "WhatsApp caiu.", draft: "Reconecte.", fix: null },
    findings: null,
    usage,
  };

  const calls: { number: number; bodies: string[] }[] = [];
  const alerts: number[] = [];
  const deps = (now: Date, over: Partial<RunDeps> = {}): RunDeps => ({
    since: async () => since,
    investigate: async (t, m) => {
      calls.push({ number: t.number, bodies: m.map((x) => x.body) });
      return output;
    },
    notify: async (n) => void alerts.push(n),
    now: () => now,
    ...over,
  });
  const broken = async (): Promise<never> => {
    throw new DiagnoseError(usage, new Error("timeout"));
  };

  /** Chamado aberto pelo app, com uma mensagem do cliente em `sent`. */
  async function ticket(sent = at(-60), created = sent, status = "open"): Promise<string> {
    const [t] = await admin`insert into support_tickets (tenant_id, source, title, status, created_at)
      values (${A}, 'app', 'Dúvida', ${status}, ${created}) returning id`;
    await say(t!.id, "não sai a confirmação", sent);
    return t!.id as string;
  }
  const say = (id: string, body: string, sent: Date, author = "customer", waKind: string | null = null) =>
    admin`insert into support_ticket_messages (ticket_id, tenant_id, author, body, wa_kind, created_at)
      values (${id}, ${A}, ${author}, ${body}, ${waKind}, ${sent})`;
  const runs = (id: string) =>
    admin`select * from support_ticket_runs where ticket_id = ${id} order by started_at, id`;

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    mod = await import("@/features/chamados/agente/runs");
    contact = await import("@/features/support/contact");
  });
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    await admin`delete from support_tickets`;
    calls.length = 0;
    alerts.length = 0;
    const [t] = await admin`insert into tenants (name) values ('Salão A') returning id`;
    A = t!.id as string;
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin`delete from platform_support_contact where updated_by = 'tr-admin'`;
    await admin.end();
  });

  it("o agente nasce desligado; ligar de novo mantém a data e desligar e ligar grava a de agora", async () => {
    await admin`delete from platform_support_contact`;
    expect(await contact.getTicketAgentSince()).toBeNull();
    await contact.setTicketAgent(true, "tr-admin");
    const first = await contact.getTicketAgentSince();
    expect(Math.abs(Date.now() - first!.getTime())).toBeLessThan(60_000);
    await admin`update platform_support_contact set ticket_agent_since = '2026-01-01T00:00:00Z'`;
    await contact.setTicketAgent(true, "tr-admin");
    expect(await contact.getTicketAgentSince()).toEqual(new Date("2026-01-01T00:00:00Z"));
    await contact.setTicketAgent(false, "tr-admin");
    expect(await contact.getTicketAgentSince()).toBeNull();
    await contact.setTicketAgent(true, "tr-admin");
    expect(Math.abs(Date.now() - (await contact.getTicketAgentSince())!.getTime())).toBeLessThan(60_000);
  });

  it("três mensagens em 40 s geram uma investigação, com as três", async () => {
    const id = await ticket(at(0));
    await say(id, "segunda", at(20));
    await say(id, "terceira", at(40));
    expect(await mod.runTicketAgent(deps(at(60)))).toEqual({ done: 0, failed: 0 });
    expect(await mod.runTicketAgent(deps(at(90)))).toEqual({ done: 1, failed: 0 });
    expect(await mod.runTicketAgent(deps(at(150)))).toEqual({ done: 0, failed: 0 });
    expect(calls.map((c) => c.bodies)).toEqual([["não sai a confirmação", "segunda", "terceira"]]);
    const [run] = await runs(id);
    expect(run).toMatchObject({
      trigger: "opened",
      status: "done",
      attempts: 1,
      result: "resolvido",
      cause: "WhatsApp caiu.",
      draft: "Reconecte.",
      fix: null,
      decision: "waiting",
      input_tokens: 100,
      output_tokens: 20,
      cache_read_tokens: 5,
      cost_micros: 200,
      latency_ms: 900,
      prompt_version: TICKET_PROMPT_VERSION,
      seen_until: at(40),
    });
    expect(alerts).toHaveLength(1);
  });

  it("duas rodadas ao mesmo tempo fazem uma investigação", async () => {
    const id = await ticket();
    const results = await Promise.all([mod.runTicketAgent(deps(start)), mod.runTicketAgent(deps(start))]);
    expect(results.map((r) => r.done).sort()).toEqual([0, 1]);
    expect(await runs(id)).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });

  it("chamado anterior à ativação, fora de aberto ou com o cliente ainda escrevendo fica de fora", async () => {
    await ticket(at(-60), new Date("2026-12-19T00:00:00Z"));
    await ticket(at(-60), at(-60), "in_progress");
    await ticket(at(-10));
    expect(await mod.runTicketAgent(deps(start))).toEqual({ done: 0, failed: 0 });
    expect(calls).toEqual([]);
  });

  it("resposta do cliente gera a segunda e vence a anterior; a 4ª não acontece", async () => {
    const id = await ticket();
    await mod.runTicketAgent(deps(start));
    await say(id, "continua", at(100));
    expect((await mod.latestSuggestion(id))!.stale).toBe(true);
    await mod.runTicketAgent(deps(at(200)));
    expect((await runs(id)).map((r) => [r.trigger, r.decision])).toEqual([
      ["opened", "superseded"],
      ["reply", "waiting"],
    ]);
    await say(id, "Chamado #1 resolvido", at(300), "team", "resolve");
    await say(id, "voltou", at(400));
    await mod.runTicketAgent(deps(at(500)));
    expect((await runs(id))[2]).toMatchObject({ trigger: "reopened", decision: "waiting" });
    await say(id, "de novo", at(600));
    expect(await mod.runTicketAgent(deps(at(700)))).toEqual({ done: 0, failed: 0 });
    expect(await runs(id)).toHaveLength(3);
    expect(await mod.latestSuggestion(id)).toMatchObject({ runs: 3, stale: true });
  });

  it("no máximo 5 por rodada", async () => {
    for (let i = 0; i < 7; i++) await ticket();
    expect((await mod.runTicketAgent(deps(start))).done).toBe(5);
    expect((await mod.runTicketAgent(deps(at(60)))).done).toBe(2);
  });

  it("com 100 nas últimas 24 h, nenhuma nova, mesmo com duas rodadas juntas", async () => {
    const old = await ticket(at(-3600));
    await admin`insert into support_ticket_runs (ticket_id, trigger, status, seen_until, started_at)
      select ${old}::uuid, 'reply', 'done', ${at(-3600)}::timestamptz, ${at(-3600)}::timestamptz from generate_series(1, 99)`;
    await ticket();
    await ticket();
    const results = await Promise.all([mod.runTicketAgent(deps(start)), mod.runTicketAgent(deps(start))]);
    expect(results[0]!.done + results[1]!.done).toBe(1);
    expect(await mod.runTicketAgent(deps(at(60)))).toEqual({ done: 0, failed: 0 });
    // Passadas as 24 h, volta
    expect((await mod.runTicketAgent(deps(at(86_400)))).done).toBe(1);
  });

  it("falha: a mesma linha roda de novo com as mensagens novas, soma o gasto e depois falha sem avisar", async () => {
    const id = await ticket();
    expect(await mod.runTicketAgent(deps(start, { investigate: broken }))).toEqual({ done: 0, failed: 1 });
    expect((await runs(id))[0]).toMatchObject({ status: "running", attempts: 1, cost_micros: 200 });
    await say(id, "alô?", at(5));
    expect(await mod.runTicketAgent(deps(at(60), { investigate: broken }))).toEqual({ done: 0, failed: 1 });
    const all = await runs(id);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      status: "failed",
      attempts: 2,
      cost_micros: 400,
      input_tokens: 200,
      seen_until: at(5),
      decision: null,
    });
    expect(alerts).toEqual([]);
    expect(await mod.runTicketAgent(deps(at(600)))).toEqual({ done: 0, failed: 0 });
  });

  it("travada há 6 minutos roda de novo uma vez e depois falha", async () => {
    const id = await ticket();
    await admin`insert into support_ticket_runs (ticket_id, trigger, status, seen_until, started_at)
      values (${id}, 'opened', 'running', ${at(-60)}, ${at(-360)})`;
    expect(await mod.runTicketAgent(deps(start, { investigate: broken }))).toEqual({ done: 0, failed: 1 });
    expect((await runs(id))[0]).toMatchObject({ status: "failed", attempts: 2 });

    const other = await ticket();
    await admin`insert into support_ticket_runs (ticket_id, trigger, status, attempts, seen_until, started_at)
      values (${other}, 'opened', 'running', 2, ${at(-60)}, ${at(-360)})`;
    expect(await mod.runTicketAgent(deps(start))).toEqual({ done: 0, failed: 1 });
    expect((await runs(other))[0]).toMatchObject({ status: "failed", attempts: 2 });
  });

  it("quem terminou depois de perder a vez não sobrescreve, mas o gasto fica", async () => {
    const id = await ticket();
    const late = deps(start, {
      investigate: async () => {
        // Enquanto o modelo não volta, a linha é retomada e termina
        await mod.runTicketAgent(deps(at(360)));
        return { ...output, diagnosis: { ...output.diagnosis, cause: "atrasada" } };
      },
    });
    await mod.runTicketAgent(late);
    const all = await runs(id);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ attempts: 2, cause: "WhatsApp caiu.", cost_micros: 400 });
    expect(alerts).toHaveLength(1);
  });

  it("chamado que saiu de aberto enquanto investigava guarda a investigação sem sugestão nem aviso", async () => {
    const id = await ticket();
    await mod.runTicketAgent(
      deps(start, {
        investigate: async () => {
          await admin`update support_tickets set status = 'in_progress' where id = ${id}`;
          return output;
        },
      }),
    );
    expect((await runs(id))[0]).toMatchObject({ status: "done", decision: "superseded", draft: "Reconecte." });
    expect(alerts).toEqual([]);
  });

  it("mensagem com microssegundos não vence a própria sugestão nem gera outra investigação", async () => {
    const id = await ticket(at(-120));
    // Literal no SQL: um parâmetro passaria por Date e perderia os microssegundos
    await admin`insert into support_ticket_messages (ticket_id, tenant_id, author, body, created_at)
      values (${id}, ${A}, 'customer', 'mais uma', '2026-12-24T11:59:00.123456Z'::timestamptz)`;
    expect(await mod.runTicketAgent(deps(start))).toEqual({ done: 1, failed: 0 });
    expect(await mod.runTicketAgent(deps(at(60)))).toEqual({ done: 0, failed: 0 });
    expect(await runs(id)).toHaveLength(1);
    expect((await mod.latestSuggestion(id))!.stale).toBe(false);
    const [seen] = await admin`select to_char(seen_until at time zone 'UTC', 'US') as us
      from support_ticket_runs where ticket_id = ${id}`;
    expect(seen!.us).toBe("123456");
  });

  /** Primeira tentativa já falhou: a linha espera a segunda. */
  const pendingRetry = (id: string) =>
    admin`insert into support_ticket_runs (ticket_id, trigger, status, seen_until, started_at, finished_at)
      values (${id}, 'opened', 'running', ${at(-60)}, ${at(-60)}, ${at(-30)})`;

  it("segunda tentativa de chamado que saiu de aberto, ou anterior à ativação, é encerrada sem rodar", async () => {
    const left = await ticket(at(-60), at(-60), "in_progress");
    const older = await ticket(at(-60), new Date("2026-12-19T00:00:00Z"));
    await pendingRetry(left);
    await pendingRetry(older);
    expect(await mod.runTicketAgent(deps(start))).toEqual({ done: 0, failed: 2 });
    expect(calls).toEqual([]);
    for (const id of [left, older]) expect((await runs(id))[0]).toMatchObject({ status: "failed", attempts: 1 });
  });

  it("a segunda tentativa roda mesmo com o limite do dia alcançado", async () => {
    const old = await ticket(at(-3600));
    await admin`insert into support_ticket_runs (ticket_id, trigger, status, seen_until, started_at)
      select ${old}::uuid, 'reply', 'done', ${at(-3600)}::timestamptz, ${at(-3600)}::timestamptz from generate_series(1, 99)`;
    const id = await ticket();
    await pendingRetry(id);
    await ticket();
    expect(await mod.runTicketAgent(deps(start))).toEqual({ done: 1, failed: 0 });
    expect((await runs(id))[0]).toMatchObject({ status: "done", attempts: 2 });
  });

  it("latestSuggestion traz as conferências em frases", async () => {
    const id = await ticket();
    expect(await mod.latestSuggestion(id)).toBeNull();
    const full = {
      whatsapp: { ok: true, state: "desconectado" },
      reminders: { ok: false },
      messages48h: { ok: false },
      failures: { ok: false },
      resendable: { ok: false },
      google: { ok: false },
      account: { ok: false },
      otherSalons: { ok: true, failing24h: 4 },
    } as const;
    await mod.runTicketAgent(deps(start, { investigate: async () => ({ ...output, findings: full }) }));
    const s = (await mod.latestSuggestion(id))!;
    expect(s).toMatchObject({
      status: "done",
      stale: false,
      runs: 1,
      result: "resolvido",
      cause: "WhatsApp caiu.",
      failingSalons: 4,
      fix: null,
      draft: "Reconecte.",
      decision: "waiting",
    });
    expect(s.lines).toContain("WhatsApp do salão: desconectado.");
  });

  it("rodando há mais de 10 minutos aparece como falha (agente desligado no meio da espera)", async () => {
    const id = await ticket();
    await pendingRetry(id);
    // A tentativa começou em at(-60)
    expect((await mod.latestSuggestion(id, at(500)))!.status).toBe("running");
    expect((await mod.latestSuggestion(id, at(600)))!.status).toBe("failed");
  });
});
