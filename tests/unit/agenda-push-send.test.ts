// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

const sendToAll = vi.hoisted(() => vi.fn());

vi.mock("@/db/client", () => ({
  getDb: () => ({ selectDistinct: () => ({ from: () => ({ where: async () => [{ id: "t1" }] }) }) }),
  // A primeira transação é a que separa os avisos; aqui ela já devolve um para cada pessoa
  withTenant: vi
    .fn()
    .mockResolvedValueOnce(
      new Map([
        ["u1", [{ title: "a", body: "b", url: "/agenda" }]],
        ["u2", [{ title: "c", body: "d", url: "/agenda" }]],
      ]),
    )
    .mockImplementation(async (_tenant: string, run: (tx: unknown) => unknown) => run({})),
}));
vi.mock("@/features/team/membership", () => ({ membersOf: async () => [] }));
vi.mock("@/features/push/core", () => ({ sendToAll }));

import { runAgendaChangePush } from "@/features/appointment-history/push-run";

describe("envio do push de mudança na agenda", () => {
  it("a falha no envio de uma pessoa não tira o aviso das outras do salão", async () => {
    sendToAll.mockRejectedValueOnce(new Error("banco fora")).mockResolvedValue({ sent: 1, removed: 0, failed: 0 });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await runAgendaChangePush({ send: vi.fn() })).toEqual({ sent: 1, removed: 0, failed: 1 });
    expect(sendToAll.mock.calls.map((call) => [...call[3]])).toEqual([["u1"], ["u2"]]);
    expect(String(log.mock.calls)).toContain("agenda_changes_push_failed");
    log.mockRestore();
  });
});
