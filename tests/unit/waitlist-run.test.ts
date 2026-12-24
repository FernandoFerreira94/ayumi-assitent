// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const membersOf = vi.hoisted(() => vi.fn(async () => []));
const matchWaitlist = vi.hoisted(() => vi.fn(async () => [] as unknown[]));

vi.mock("@/db/client", () => {
  const tx = {
    update: () => ({ set: () => ({ where: async () => [] }) }),
    // Ofertas já avisadas: nenhuma
    select: () => ({ from: () => ({ where: async () => [] }) }),
  };
  return {
    getDb: () => ({ select: () => ({ from: async () => [{ id: "t1" }] }) }),
    withTenant: async (_tenant: string, run: (t: unknown) => unknown) => run(tx),
  };
});
vi.mock("@/features/team/membership", () => ({ membersOf }));
vi.mock("@/features/waitlist/match", () => ({ matchWaitlist }));

import { runWaitlist } from "@/features/waitlist/run";

describe("rodada da lista de espera", () => {
  beforeEach(() => vi.clearAllMocks());

  it("salão sem horário novo não tem a equipe lida", async () => {
    expect(await runWaitlist({ send: vi.fn() })).toEqual({ sent: 0, removed: 0, failed: 0 });
    expect(matchWaitlist).toHaveBeenCalledOnce();
    expect(membersOf).not.toHaveBeenCalled();
  });

  it("vaga ocupada enquanto a equipe era lida não é oferecida", async () => {
    const slotStart = new Date("2030-03-04T17:00:00Z");
    matchWaitlist.mockResolvedValueOnce([{ date: "2030-03-04", slotStart, entries: [{ id: "e1" }] }]);
    const send = vi.fn();
    expect(await runWaitlist({ send })).toEqual({ sent: 0, removed: 0, failed: 0 });
    expect(matchWaitlist).toHaveBeenCalledTimes(2);
    expect(send).not.toHaveBeenCalled();
  });
});
