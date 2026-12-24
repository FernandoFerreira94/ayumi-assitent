// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const transaction = vi.fn(async () => ({ code: "RATE_LIMITED" }));
vi.mock("@/db/client", () => ({
  getDb: () => ({
    select: () => ({ from: () => ({ where: async () => [{ closedAt: null, trialEndsAt: new Date("2027-01-08T02:59:59.999Z") }] }) }),
    transaction,
  }),
  // Equipe de uma pessoa: cabe no Individual
  withTenant: async () => 1,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/tenant", () => ({
  requireTenant: async () => ({ tenantId: "t", userId: "u", userEmail: "dona@teste.local", role: "owner", professionalId: null }),
}));
vi.mock("@/features/billing/tenant-flag", () => ({
  canCheckout: async () => true,
  checkoutOpenFor: async () => true,
  billingEnabledFor: async () => true,
  isTestAccount: async () => false,
}));
vi.mock("@/features/billing/view", () => ({
  tenantInCourtesy: async () => false,
  loadPaid: async () => null,
  loadPlanView: vi.fn(),
}));
vi.mock("@/features/billing/mercadopago-billing", () => ({ createMercadoPagoBilling: () => ({}) }));

import * as actions from "@/features/billing/actions";

const subscribe = (shownDay?: unknown) =>
  actions.startSubscriptionAction({
    planId: "individual",
    interval: "month",
    autoAgenda: false,
    payerEmail: "p@teste.local",
    shownDay,
  });

describe("a data que a tela mostrou é conferida antes de criar qualquer coisa", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T12:00:00Z") });
    vi.stubEnv("BETTER_AUTH_URL", "https://app.bubbly.app.br");
    transaction.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it.each([
    ["outra data", "10/02/2027"],
    ["hoje, mas o teste segue", null],
  ])("%s: recusa sem abrir a transação", async (_, day) => {
    expect(await subscribe(day)).toEqual({ ok: false, code: "BILLING_UNAVAILABLE", field: "shownDay" });
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each([
    ["a mesma data", "08/01/2027"],
    ["chamada que não mostra data", undefined],
  ])("%s: segue para o checkout", async (_, day) => {
    expect(await subscribe(day)).toMatchObject({ code: "RATE_LIMITED" });
    expect(transaction).toHaveBeenCalledOnce();
  });

  it("tela dizia uma data e o teste já acabou: recusa", async () => {
    vi.setSystemTime(new Date("2027-01-08T12:00:00Z"));
    expect(await subscribe("08/01/2027")).toMatchObject({ field: "shownDay" });
    expect(transaction).not.toHaveBeenCalled();
  });
});
