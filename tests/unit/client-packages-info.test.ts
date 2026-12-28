import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ balance: vi.fn(), optedOutAt: null as Date | null }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/tenant", () => ({ requireTenant: async () => ({ tenantId: "t1", userId: "u1", role: "owner" }) }));
const tx = {
  selectDistinct: () => ({ from: () => ({ where: async () => [] }) }),
  select: () => ({ from: () => ({ where: async () => [{ optedOutAt: h.optedOutAt }] }) }),
};
vi.mock("@/db/client", () => ({
  getDb: () => ({}),
  withTenant: (_t: string, fn: (x: unknown) => unknown) => fn(tx),
}));
vi.mock("@/features/wallet/packages", async (orig) => ({ ...(await orig<object>()), clientPackageList: async () => [] }));
vi.mock("@/features/wallet/names", () => ({ professionalNames: async () => ({}) }));
vi.mock("@/features/wallet/core", async (orig) => ({ ...(await orig<object>()), clientBalance: h.balance }));

import { loadClientPackages } from "@/features/wallet/actions";

const ID = "11111111-1111-4111-8111-111111111111";

describe("loadClientPackages leva o que o bloco da mensagem precisa", () => {
  it("crédito e saída das mensagens do cliente escolhido", async () => {
    h.balance.mockResolvedValue(2500);
    h.optedOutAt = new Date();
    const r = await loadClientPackages(ID);
    expect(r).toMatchObject({ ok: true, data: { creditCents: 2500, optedOut: true } });
    expect(h.balance).toHaveBeenCalledWith(tx, ID);
  });

  it("quem não saiu", async () => {
    h.balance.mockResolvedValue(0);
    h.optedOutAt = null;
    expect(await loadClientPackages(ID)).toMatchObject({ ok: true, data: { creditCents: 0, optedOut: false } });
  });
});
