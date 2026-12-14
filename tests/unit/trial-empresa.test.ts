/**
 * Teste grátis x equipe: o aviso de "assine" é de quem paga. Profissional e gerente não recebem o push do
 * teste no aparelho delas (billing.manage é só da dona).
 */
import { describe, expect, it, vi } from "vitest";

const { sendToAll, port } = vi.hoisted(() => ({
  sendToAll: vi.fn().mockResolvedValue({ sent: 1, removed: 0, failed: 0 }),
  port: { send: vi.fn() },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({
  getDb: () => ({ execute: async () => [{ user_id: "dona" }] }),
  withTenant: async (_id: string, fn: (tx: unknown) => unknown) => fn({}),
}));
vi.mock("@/features/push/core", () => ({ sendToAll }));
vi.mock("@/features/push/webpush", () => ({ pushFromEnv: () => port }));
vi.mock("@/features/google/server", () => ({ revokeGoogleOfUser: vi.fn() }));
vi.mock("@/features/billing/purge", () => ({ purgeTenantData: vi.fn() }));

import { realClosureDeps } from "@/features/billing/closure-run";
import { trialPush } from "@/features/billing/trial-notice";

describe("push do teste grátis", () => {
  it("vai só para os aparelhos da dona", async () => {
    await expect(realClosureDeps().pushTenant("salao-1", trialPush("warn3"))).resolves.toBe(1);
    expect(sendToAll).toHaveBeenCalledWith({}, port, trialPush("warn3"), new Set(["dona"]));
  });
});
