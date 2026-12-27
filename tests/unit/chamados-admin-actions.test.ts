// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const teamWrite = vi.fn();
const pushTargets = vi.fn(async () => new Set(["dona"]));
const teamRetry = vi.fn();
vi.mock("@/features/chamados/admin-write", () => ({ teamWrite, pushTargets, teamRetry }));
const logAdminAccess = vi.fn<(input: unknown) => Promise<void>>(async () => {});
vi.mock("@/features/admin/audit", () => ({ logAdminAccess }));
const requireAdmin = vi.fn(async () => ({ userId: "admin" }));
vi.mock("@/features/admin/guard", () => ({ requireAdmin }));
const approveSuggestion = vi.fn();
const rejectSuggestion = vi.fn();
vi.mock("@/features/chamados/agente/decide", () => ({ approveSuggestion, rejectSuggestion }));
const waState = vi.fn(async () => "open");
vi.mock("@/features/chamados/agente/findings", () => ({ dbFindingsDeps: () => ({ waState }) }));
const sendPasswordReset = vi.fn(async () => true);
vi.mock("@/features/suporte-ia/store", () => ({ dbToolDeps: () => ({ sendPasswordReset }) }));
const setTicketAgent = vi.fn(async () => {});
vi.mock("@/features/support/contact", () => ({ setTicketAgent }));
const sendToAll = vi.fn(async () => {});
vi.mock("@/features/push/core", () => ({ sendToAll }));
const port = { send: vi.fn() };
vi.mock("@/features/push/webpush", () => ({ pushFromEnv: () => port }));
vi.mock("@/db/client", () => ({ withTenant: async (_t: string, fn: (tx: object) => unknown) => fn({}) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { ERROR_MESSAGES } = await import("@/lib/errors");
const { answerTicket, retryTicketMessage, approveSuggestionAction, rejectSuggestionAction, setTicketAgentAction } =
  await import("@/features/chamados/admin-actions");
const answer = () => answerTicket({ number: 1042, kind: "reply", body: "Já voltou" });
/** O push sai sem await: espera a fila de tarefas esvaziar. */
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => vi.clearAllMocks());

describe("answerTicket", () => {
  it("com salão: registra o alvo e manda o push só depois de gravar", async () => {
    teamWrite.mockResolvedValue({ tenantId: "salao", openedBy: "quem" });
    expect(await answer()).toMatchObject({ ok: true });
    await settle();
    expect(logAdminAccess).toHaveBeenCalledWith({ userId: "admin", action: "ticket_reply", target: "salao" });
    expect(pushTargets).toHaveBeenCalledWith("salao", "quem", false);
    expect(sendToAll).toHaveBeenCalledTimes(1);
    expect(teamWrite.mock.invocationCallOrder[0]!).toBeLessThan(sendToAll.mock.invocationCallOrder[0]!);
  });

  it.each([
    ["ask", true, "A equipe espera sua resposta no chamado #1042."],
    ["resolve", false, "Novidade no chamado #1042."],
  ] as const)("%s: o push diz se espera resposta", async (kind, awaits, body) => {
    teamWrite.mockResolvedValue({ tenantId: "salao", openedBy: "quem" });
    expect(await answerTicket({ number: 1042, kind, body: "Qual tela?" })).toMatchObject({ ok: true });
    await settle();
    expect(pushTargets).toHaveBeenCalledWith("salao", "quem", awaits);
    expect(sendToAll).toHaveBeenCalledWith({}, port, expect.objectContaining({ body }), new Set(["dona"]));
  });

  it("sem conta: registra sem alvo e não manda push", async () => {
    teamWrite.mockResolvedValue({ tenantId: null, openedBy: null });
    expect(await answer()).toMatchObject({ ok: true });
    await settle();
    expect(logAdminAccess).toHaveBeenCalledWith({ userId: "admin", action: "ticket_reply", target: undefined });
    expect(sendToAll).not.toHaveBeenCalled();
  });

  it("nada gravado (resolvido ou inexistente): nem registro nem push", async () => {
    teamWrite.mockResolvedValue(null);
    expect(await answer()).toMatchObject({ ok: false, code: "TICKET_CLOSED" });
    await settle();
    expect(logAdminAccess).not.toHaveBeenCalled();
    expect(sendToAll).not.toHaveBeenCalled();
  });

  it("a tela do Admin não envia 'check'", async () => {
    expect(await answerTicket({ number: 1042, kind: "check" as never, body: "Reconecte." })).toMatchObject({ ok: false });
    expect(teamWrite).not.toHaveBeenCalled();
  });

  it("falha ao gravar: erro e nenhum push", async () => {
    teamWrite.mockRejectedValue(new Error("banco"));
    expect(await answer()).toMatchObject({ ok: false, code: "UNKNOWN" });
    await settle();
    expect(sendToAll).not.toHaveBeenCalled();
  });
});

describe("retryTicketMessage", () => {
  const ID = "8f4e8a1c-1b2d-4c3e-9f10-123456789abc";

  it("recoloca a falha na fila e registra", async () => {
    teamRetry.mockResolvedValue({ tenantId: "salao" });
    expect(await retryTicketMessage(ID)).toMatchObject({ ok: true });
    expect(teamRetry).toHaveBeenCalledWith(ID, expect.any(Date));
    expect(logAdminAccess).toHaveBeenCalledWith({ userId: "admin", action: "ticket_retry", target: "salao" });
  });

  it("pergunta de chamado que já não espera: recusa com aviso claro", async () => {
    teamRetry.mockResolvedValue("not_waiting");
    expect(await retryTicketMessage(ID)).toMatchObject({ ok: false, code: "TICKET_NOT_WAITING" });
    expect(logAdminAccess).not.toHaveBeenCalled();
  });

  it("id inválido ou mensagem que não está em falha: nada", async () => {
    expect(await retryTicketMessage("x")).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(teamRetry).not.toHaveBeenCalled();
    teamRetry.mockResolvedValue(null);
    expect(await retryTicketMessage(ID)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(logAdminAccess).not.toHaveBeenCalled();
  });
});

describe("sugestão do agente", () => {
  const RUN = "8f4e8a1c-1b2d-4c3e-9f10-123456789abc";
  const approve = (body = "Reconecte o WhatsApp.", runId = RUN) => approveSuggestionAction({ runId, body });
  const done = { ok: true, tenantId: "salao", openedBy: "quem", number: 1042, edited: false, kind: "reply" };

  it("sugestão vencida pede para ler a mensagem nova, sem prometer outra investigação", () => {
    expect(ERROR_MESSAGES.SUGGESTION_STALE).toBe("A pessoa escreveu de novo. Confira a mensagem nova antes de responder.");
  });

  it("sem admin, nada roda", async () => {
    for (const call of [() => approve(), () => rejectSuggestionAction(RUN), () => setTicketAgentAction(true)]) {
      requireAdmin.mockRejectedValueOnce(new Error("não é admin"));
      await expect(call()).rejects.toThrow("não é admin");
    }
    for (const f of [approveSuggestion, rejectSuggestion, setTicketAgent, logAdminAccess]) expect(f).not.toHaveBeenCalled();
  });

  it("runId que não é uuid: NOT_FOUND sem tocar no banco", async () => {
    expect(await approve("Oi", "x")).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await rejectSuggestionAction("x")).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(approveSuggestion).not.toHaveBeenCalled();
    expect(rejectSuggestion).not.toHaveBeenCalled();
  });

  it.each(["   ", "a".repeat(2001)])("corpo vazio ou grande demais: VALIDATION", async (body) => {
    expect(await approve(body)).toMatchObject({ ok: false, code: "VALIDATION", field: "body" });
    expect(approveSuggestion).not.toHaveBeenCalled();
  });

  it.each([
    ["gone", "NOT_FOUND"],
    ["stale", "SUGGESTION_STALE"],
    ["closed", "TICKET_CLOSED"],
    ["fix_unavailable", "FIX_UNAVAILABLE"],
  ])("recusa %s vira %s, sem registro nem push", async (error, code) => {
    approveSuggestion.mockResolvedValue({ ok: false, error });
    expect(await approve()).toMatchObject({ ok: false, code });
    await settle();
    expect(logAdminAccess).not.toHaveBeenCalled();
    expect(sendToAll).not.toHaveBeenCalled();
  });

  it("aprova com o corpo limpo e as peças do servidor, registra sem texto e avisa depois de gravar", async () => {
    approveSuggestion.mockResolvedValue(done);
    expect(await approve("  Reconecte.\r\n\r\n\r\nObrigada  ")).toMatchObject({ ok: true });
    await settle();
    const [input, deps] = approveSuggestion.mock.calls[0]!;
    expect(input).toEqual({ runId: RUN, body: "Reconecte.\n\nObrigada", userId: "admin", now: expect.any(Date) });
    await deps.waState("salao");
    await deps.sendPasswordReset("salao");
    expect(waState).toHaveBeenCalledWith("salao");
    expect(sendPasswordReset).toHaveBeenCalledWith("salao");
    expect(logAdminAccess).toHaveBeenCalledWith({ userId: "admin", action: "ticket_agent_approve", target: "salao" });
    expect(pushTargets).toHaveBeenCalledWith("salao", "quem", false);
    expect(sendToAll).toHaveBeenCalledTimes(1);
    expect(approveSuggestion.mock.invocationCallOrder[0]!).toBeLessThan(sendToAll.mock.invocationCallOrder[0]!);
  });

  it.each(["ask", "check"])("sugestão '%s': o push avisa que espera resposta", async (kind) => {
    approveSuggestion.mockResolvedValue({ ...done, kind });
    expect(await approve()).toMatchObject({ ok: true });
    await settle();
    expect(pushTargets).toHaveBeenCalledWith("salao", "quem", true);
  });

  it("texto editado registra como edição; sem salão, sem push", async () => {
    approveSuggestion.mockResolvedValue({ ...done, tenantId: null, openedBy: null, edited: true });
    expect(await approve()).toMatchObject({ ok: true });
    await settle();
    expect(logAdminAccess).toHaveBeenCalledWith({ userId: "admin", action: "ticket_agent_edit", target: undefined });
    expect(sendToAll).not.toHaveBeenCalled();
  });

  it("falha ao aprovar: erro e nenhum push", async () => {
    approveSuggestion.mockRejectedValue(new Error("banco"));
    expect(await approve()).toMatchObject({ ok: false, code: "UNKNOWN" });
    await settle();
    expect(sendToAll).not.toHaveBeenCalled();
  });

  it("descarta e registra; o que já não espera é NOT_FOUND", async () => {
    rejectSuggestion.mockResolvedValue(true);
    expect(await rejectSuggestionAction(RUN)).toMatchObject({ ok: true });
    expect(rejectSuggestion).toHaveBeenCalledWith(RUN, "admin", expect.any(Date));
    expect(logAdminAccess).toHaveBeenCalledWith({ userId: "admin", action: "ticket_agent_reject", target: RUN });
    logAdminAccess.mockClear();
    rejectSuggestion.mockResolvedValue(false);
    expect(await rejectSuggestionAction(RUN)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(logAdminAccess).not.toHaveBeenCalled();
  });

  it.each([
    [true, "ticket_agent_on"],
    [false, "ticket_agent_off"],
  ])("liga e desliga o agente (%s)", async (on, action) => {
    expect(await setTicketAgentAction(on)).toMatchObject({ ok: true });
    expect(setTicketAgent).toHaveBeenCalledWith(on, "admin");
    expect(logAdminAccess).toHaveBeenCalledWith({ userId: "admin", action });
  });

  it("valor que não é booleano não mexe na chave", async () => {
    expect(await setTicketAgentAction("sim" as never)).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(setTicketAgent).not.toHaveBeenCalled();
  });
});
