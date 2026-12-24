// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { DiagnoseError } from "@/features/chamados/agente/diagnose";
import { runTicketAgent, type Job, type RunDeps, type RunStore } from "@/features/chamados/agente/runs";
import { suggestionAlert } from "@/features/chamados/texts";

const now = new Date("2026-12-24T12:00:00Z");
const since = new Date("2026-12-01T00:00:00Z");
const usage = { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, costMicros: 200, latencyMs: 900 };
const result = {
  diagnosis: { result: "resolvido" as const, cause: "Causa secreta", draft: "Resposta", fix: null },
  findings: null,
  usage,
};

const job = (id: string, number: number): Job => ({
  runId: `run-${id}`,
  attempt: 1,
  ticket: {
    id,
    number,
    tenantId: null,
    phone: "+5512999990000",
    openedBy: null,
    source: "whatsapp",
    reason: null,
    title: "Título da Maria",
  },
  messages: [{ author: "customer", body: "meu telefone é 12 99999-0000" }],
});

const fakeStore = (jobs: Job[]) => ({
  sweep: vi.fn<RunStore["sweep"]>(async () => 0),
  candidates: vi.fn<RunStore["candidates"]>(async () => jobs.map((j) => j.ticket.id)),
  reserve: vi.fn<RunStore["reserve"]>(async (id) => jobs.find((j) => j.ticket.id === id) ?? null),
  finish: vi.fn<RunStore["finish"]>(async () => "waiting"),
  fail: vi.fn<RunStore["fail"]>(async () => {}),
});

const baseDeps = () => ({
  since: vi.fn<RunDeps["since"]>(async () => since),
  investigate: vi.fn<RunDeps["investigate"]>(async () => result),
  notify: vi.fn<RunDeps["notify"]>(async () => {}),
  now: () => now,
});
const fakeDeps = (over: Partial<ReturnType<typeof baseDeps>> = {}) => ({ ...baseDeps(), ...over });

afterEach(() => vi.restoreAllMocks());
const logged = () => {
  const lines: string[] = [];
  for (const level of ["log", "warn", "error"] as const)
    vi.spyOn(console, level).mockImplementation((...a: unknown[]) => void lines.push(a.join(" ")));
  return lines;
};

describe("runTicketAgent", () => {
  it("desligado não consulta nada", async () => {
    const store = fakeStore([job("a", 1001)]);
    const deps = fakeDeps({ since: vi.fn(async () => null) });
    expect(await runTicketAgent(deps, store)).toEqual({ done: 0, failed: 0 });
    for (const f of Object.values(store)) expect(f).not.toHaveBeenCalled();
    expect(deps.investigate).not.toHaveBeenCalled();
  });

  it("grava antes de avisar, e o aviso leva só número e resultado", async () => {
    const order: string[] = [];
    const store = fakeStore([job("a", 1001)]);
    store.finish.mockImplementation(async () => (order.push("gravou"), "waiting"));
    const deps = fakeDeps({ notify: vi.fn(async () => void order.push("avisou")) });
    expect(await runTicketAgent(deps, store)).toEqual({ done: 1, failed: 0 });
    expect(order).toEqual(["gravou", "avisou"]);
    expect(deps.notify.mock.calls).toEqual([[1001, "resolvido"]]);
  });

  it.each(["discarded", "lost"] as const)("sugestão %s não avisa", async (saved) => {
    const store = fakeStore([job("a", 1001)]);
    store.finish.mockResolvedValue(saved);
    const deps = fakeDeps();
    await runTicketAgent(deps, store);
    expect(deps.notify).not.toHaveBeenCalled();
  });

  it("erro num chamado não para os outros, e o gasto da falha é gravado", async () => {
    const lines = logged();
    const jobs = [job("a", 1001), job("b", 1002), job("c", 1003)];
    const store = fakeStore(jobs);
    store.reserve.mockImplementationOnce(async () => {
      throw new Error("banco caiu");
    });
    const deps = fakeDeps();
    deps.investigate.mockImplementationOnce(async () => {
      throw new DiagnoseError(usage, new TypeError("meu telefone é 12 99999-0000"));
    });
    expect(await runTicketAgent(deps, store)).toEqual({ done: 1, failed: 2 });
    expect(store.fail.mock.calls).toEqual([[jobs[1], usage, now]]);
    expect(deps.notify.mock.calls).toEqual([[1003, "resolvido"]]);
    const all = lines.join("\n");
    expect(all).toContain("TypeError");
    expect(all).not.toMatch(/99999|Maria/);
  });

  it("erro depois da reserva leva o número do chamado no log", async () => {
    const lines = logged();
    const store = fakeStore([job("a", 1001)]);
    store.finish.mockRejectedValue(new Error("banco caiu"));
    expect(await runTicketAgent(fakeDeps(), store)).toEqual({ done: 0, failed: 1 });
    expect(lines.find((l) => l.includes("ticket_agent_error"))).toContain("1001");
  });

  it("aviso que falha não desfaz nem para a rodada", async () => {
    logged();
    const store = fakeStore([job("a", 1001), job("b", 1002)]);
    const deps = fakeDeps({
      notify: vi.fn(async () => {
        throw new Error("ntfy");
      }),
    });
    expect(await runTicketAgent(deps, store)).toEqual({ done: 2, failed: 0 });
    expect(store.fail).not.toHaveBeenCalled();
  });

  it("chamado que outro worker reservou é pulado, e o que a varredura encerra conta como falha", async () => {
    const store = fakeStore([job("a", 1001)]);
    store.reserve.mockResolvedValue(null);
    store.sweep.mockResolvedValue(2);
    const deps = fakeDeps();
    expect(await runTicketAgent(deps, store)).toEqual({ done: 0, failed: 2 });
    expect(deps.investigate).not.toHaveBeenCalled();
  });
});

describe("suggestionAlert", () => {
  it("leva só o número", () => {
    expect(suggestionAlert(1042, "resolvido")).toEqual({
      title: "Bubbly Admin",
      body: "Chamado #1042: sugestão pronta.",
      url: "/admin/suporte?chamado=1042",
      tag: "chamado-1042",
    });
    expect(suggestionAlert(1042, "so_equipe").body).toBe("Chamado #1042: investigado, precisa de você.");
  });
});
