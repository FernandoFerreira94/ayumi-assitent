// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const connectAccount = vi.fn();
const exchangeCode = vi.fn();
const cookieDelete = vi.fn();
let from = "";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => ({ value: n === "mp_from" ? from : "verifier" }), delete: cookieDelete }),
}));
vi.mock("@/db/client", () => ({ withTenant: (_t: string, fn: (tx: unknown) => unknown) => fn("tx") }));
vi.mock("@/lib/tenant", () => {
  const t = async () => ({ tenantId: "T1", role: "owner", professionalId: null });
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("@/features/payments/accounts", () => ({ mpEnabled: () => true, connectAccount }));
vi.mock("@/features/payments/mercadopago", () => ({ createMercadoPago: () => ({ exchangeCode }) }));
vi.mock("@/features/payments/oauth-state", () => ({
  readState: (s: string | null) => (s === "ok-state" ? { tenantId: "T1" } : null),
}));

const BASE = "https://app.test";
const call = async (qs: string) => {
  const { GET } = await import("@/app/api/payments/mercadopago/callback/route");
  return GET(new Request(`${BASE}/api/payments/mercadopago/callback?${qs}`));
};

describe("volta do Mercado Pago (callback do OAuth)", () => {
  beforeEach(() => {
    process.env.BETTER_AUTH_URL = BASE;
    connectAccount.mockReset();
    exchangeCode.mockReset();
    from = "";
  });

  it("conectou: grava a conta já como forma do sinal e abre Pagamentos > Configurar com ?mp=ok", async () => {
    exchangeCode.mockResolvedValue({ accessToken: "x" });
    const res = await call("code=abc&state=ok-state");
    expect(connectAccount).toHaveBeenCalledWith("tx", "T1", { accessToken: "x" });
    expect(res.headers.get("location")).toBe(`${BASE}/pagamentos?aba=configurar&mp=ok`);
  });

  it("desistiu na tela do Mercado Pago: nada muda e volta com ?mp=cancelado", async () => {
    const res = await call("error=access_denied&state=ok-state");
    expect(exchangeCode).not.toHaveBeenCalled();
    expect(connectAccount).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe(`${BASE}/pagamentos?aba=configurar&mp=cancelado`);
  });

  it("state de outro estabelecimento ou troca falhou: nada muda e volta com ?mp=erro", async () => {
    expect((await call("code=abc&state=outro")).headers.get("location")).toContain("mp=erro");
    exchangeCode.mockRejectedValue(new Error("boom"));
    expect((await call("code=abc&state=ok-state")).headers.get("location")).toContain("mp=erro");
    expect(connectAccount).not.toHaveBeenCalled();
  });

  it("quem saiu de Agendamento online volta para lá; outro valor no cookie é ignorado", async () => {
    exchangeCode.mockResolvedValue({ accessToken: "x" });
    from = "link";
    expect((await call("code=abc&state=ok-state")).headers.get("location")).toBe(`${BASE}/ajustes/agendamento?mp=ok`);
    expect((await call("error=access_denied&state=ok-state")).headers.get("location")).toBe(`${BASE}/ajustes/agendamento?mp=cancelado`);
    from = "https://mal.example";
    expect((await call("code=abc&state=ok-state")).headers.get("location")).toBe(`${BASE}/pagamentos?aba=configurar&mp=ok`);
  });
});
