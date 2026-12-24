// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

let userAgent = "";
const canCheckout = vi.fn(async () => false);
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": userAgent }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/tenant", () => ({
  requireTenant: async () => ({ tenantId: "t", userId: "u", userEmail: "dona@teste.local", role: "owner", professionalId: null }),
}));
vi.mock("@/features/billing/tenant-flag", () => ({
  canCheckout: () => canCheckout(),
  checkoutOpenFor: async () => false,
  billingEnabledFor: async () => false,
  isTestAccount: async () => false,
}));

import * as actions from "@/features/billing/actions";

const input = { planId: "individual", interval: "month", autoAgenda: false, payerEmail: "p@teste.local" };
const calls = {
  assinar: () => actions.startSubscriptionAction(input),
  anual: () => actions.switchToYearlyAction(),
  ajustar: () => actions.changePlanAction(input),
};

describe("aplicativo de loja não abre cobrança", () => {
  beforeEach(() => canCheckout.mockClear());

  it.each(Object.entries(calls))("%s: recusa antes de olhar a chave", async (_, call) => {
    userAgent = "Mozilla/5.0 (iPhone) BubblyApp/1.0";
    canCheckout.mockResolvedValue(true);
    expect(await call()).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
    expect(canCheckout).not.toHaveBeenCalled();
  });

  it.each(Object.entries(calls))("%s: no navegador segue para a chave", async (_, call) => {
    userAgent = "Mozilla/5.0 (iPhone) Safari";
    canCheckout.mockResolvedValue(false);
    await call();
    expect(canCheckout).toHaveBeenCalled();
  });
});
