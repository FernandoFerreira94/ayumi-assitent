// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

const membersOf = vi.hoisted(() => vi.fn(async () => []));
const matchWaitlist = vi.hoisted(() => vi.fn(async () => [] as unknown[]));

vi.mock("@/db/client", () => {
  const tx = { update: () => ({ set: () => ({ where: async () => [] }) }) };
  return {
    getDb: () => ({ select: () => ({ from: async () => [{ id: "t1" }] }) }),
    withTenant: async (_tenant: string, run: (t: unknown) => unknown) => run(tx),
  };
});
vi.mock("@/features/team/membership", () => ({ membersOf }));
vi.mock("@/features/waitlist/match", () => ({ matchWaitlist }));

import { runWaitlist } from "@/features/waitlist/run";

describe("rodada da lista de espera", () => {
  it("salão sem horário novo não tem a equipe lida", async () => {
    expect(await runWaitlist({ send: vi.fn() })).toEqual({ sent: 0, removed: 0, failed: 0 });
    expect(matchWaitlist).toHaveBeenCalledOnce();
    expect(membersOf).not.toHaveBeenCalled();
  });
});
