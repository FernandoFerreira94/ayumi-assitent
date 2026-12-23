// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const core = {
  openTicket: vi.fn(),
  replyToTicket: vi.fn(),
  confirmTicket: vi.fn(),
  markTicketRead: vi.fn(),
  loginPhone: vi.fn(async () => "+5511900000000"),
};
vi.mock("@/features/chamados/core", () => core);
const notifyOwner = vi.fn(async (_alert: unknown) => {});
vi.mock("@/features/admin/notify-owner", () => ({ notifyOwner }));
vi.mock("@/lib/tenant", () => ({ requireTenant: async () => ({ tenantId: "salao", userId: "ana", role: "owner" }) }));
let inTransaction = false;
vi.mock("@/db/client", () => ({
  withTenant: async (_t: string, fn: (tx: object) => unknown) => {
    inTransaction = true;
    try {
      return await fn({});
    } finally {
      inTransaction = false;
    }
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { openTicketAction, writeTicketAction } = await import("@/features/chamados/actions");

beforeEach(() => vi.clearAllMocks());

describe("openTicketAction", () => {
  it("abre, devolve o número e avisa o dono sem o texto da pessoa", async () => {
    core.openTicket.mockResolvedValue({ status: "opened", number: 1042 });
    expect(await openTicketAction("Cobrança em dobro")).toMatchObject({ ok: true, data: { number: 1042 } });
    expect(notifyOwner).toHaveBeenCalledTimes(1);
    const alert = JSON.stringify(notifyOwner.mock.calls[0]);
    expect(alert).toContain("1042");
    expect(alert).not.toContain("Cobrança em dobro");
  });

  it("lê o telefone antes de abrir a transação do salão", async () => {
    core.openTicket.mockResolvedValue({ status: "opened", number: 1042 });
    core.loginPhone.mockImplementationOnce(async () => {
      expect(inTransaction).toBe(false);
      return "+5511900000000";
    });
    expect(await openTicketAction("oi")).toMatchObject({ ok: true });
  });

  it("limite do dia: erro próprio e nenhum aviso", async () => {
    core.openTicket.mockResolvedValue({ status: "limit" });
    expect(await openTicketAction("oi")).toMatchObject({ ok: false, code: "TICKET_LIMIT" });
    expect(notifyOwner).not.toHaveBeenCalled();
  });
});

describe("writeTicketAction", () => {
  it("mensagens seguidas geram um aviso só", async () => {
    core.replyToTicket.mockResolvedValueOnce({ result: "sent", notifyOwner: true });
    core.replyToTicket.mockResolvedValueOnce({ result: "sent", notifyOwner: false });
    expect(await writeTicketAction(1042, "um")).toMatchObject({ ok: true });
    expect(await writeTicketAction(1042, "dois")).toMatchObject({ ok: true });
    expect(notifyOwner).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["not_found", "NOT_FOUND"],
    ["closed", "TICKET_CLOSED"],
    ["rate_limited", "SUPPORT_RATE_LIMITED"],
  ])("%s vira %s, sem aviso", async (result, code) => {
    core.replyToTicket.mockResolvedValue({ result, notifyOwner: false });
    expect(await writeTicketAction(1042, "oi")).toMatchObject({ ok: false, code });
    expect(notifyOwner).not.toHaveBeenCalled();
  });
});
