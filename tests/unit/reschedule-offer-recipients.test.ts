// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

const sendToAll = vi.hoisted(() => vi.fn(async () => ({ sent: 1, removed: 0, failed: 0 })));

vi.mock("@/db/client", () => ({
  getDb: vi.fn(),
  withTenant: vi
    .fn()
    // fecha a oferta
    .mockResolvedValueOnce([{ id: "o1" }])
    // lê de quem é o horário
    .mockRejectedValueOnce(new Error("sem conexão"))
    .mockImplementation(async (_tenant: string, run: (tx: unknown) => unknown) => run({})),
}));
vi.mock("@/features/push/core", () => ({ sendToAll }));

import { answerRescheduleOffer } from "@/features/reschedule-offers/answer";

describe("push da resposta à oferta de horários", () => {
  it("sem conseguir saber de quem é o horário, avisa todos os aparelhos e registra no log", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await answerRescheduleOffer(
      {
        tenantId: "t1",
        client: { id: "c1", name: "Lia Souza", phone: "+5511900000000" },
        offer: {
          id: "o1",
          appointmentId: "a1",
          slots: [{ startsAt: "2030-05-15T17:00:00Z", endsAt: "2030-05-15T18:00:00Z" }],
          questionAt: new Date(),
        },
        // a opção depois da última é "nenhum desses"
        text: "2",
      },
      { portFor: async () => null, push: { send: vi.fn() }, now: new Date() } as never,
    );
    expect(sendToAll).toHaveBeenCalledOnce();
    expect((sendToAll.mock.calls[0] as unknown[])[3]).toBeUndefined();
    expect(String(log.mock.calls)).toContain("reschedule_offer_recipients_failed");
    log.mockRestore();
  });
});
