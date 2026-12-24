// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const teamWrite = vi.fn();
const pushTargets = vi.fn(async () => new Set(["dona"]));
const teamRetry = vi.fn();
vi.mock("@/features/chamados/admin-write", () => ({ teamWrite, pushTargets, teamRetry }));
const logAdminAccess = vi.fn<(input: unknown) => Promise<void>>(async () => {});
vi.mock("@/features/admin/audit", () => ({ logAdminAccess }));
vi.mock("@/features/admin/guard", () => ({ requireAdmin: async () => ({ userId: "admin" }) }));
const sendToAll = vi.fn(async () => {});
vi.mock("@/features/push/core", () => ({ sendToAll }));
const port = { send: vi.fn() };
vi.mock("@/features/push/webpush", () => ({ pushFromEnv: () => port }));
vi.mock("@/db/client", () => ({ withTenant: async (_t: string, fn: (tx: object) => unknown) => fn({}) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { answerTicket, retryTicketMessage } = await import("@/features/chamados/admin-actions");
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
    expect(pushTargets).toHaveBeenCalledWith("salao", "quem");
    expect(sendToAll).toHaveBeenCalledTimes(1);
    expect(teamWrite.mock.invocationCallOrder[0]!).toBeLessThan(sendToAll.mock.invocationCallOrder[0]!);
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
