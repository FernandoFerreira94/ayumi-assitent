// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createMercadoPago } from "@/features/payments/mercadopago";
import { MpAuthError } from "@/features/payments/gateway";

const env = { MP_CLIENT_ID: "app-1", MP_CLIENT_SECRET: "sec", MP_SANDBOX: "true" };
const now = new Date("2026-12-03T14:00:00Z");
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const pixReply = {
  id: "ORD01HRYFWNYRE1MR1E60MW3X0T2P",
  type: "online",
  total_amount: "30.00",
  external_reference: "charge-1",
  country_code: "BRA",
  status: "action_required",
  status_detail: "waiting_transfer",
  transactions: {
    payments: [
      {
        id: "PAY01HRYFXQ53Q3JPEC48MYWMR0TE",
        status: "action_required",
        amount: "30.00",
        payment_method: { id: "pix", type: "bank_transfer", qr_code: "000201...", qr_code_base64: "iVBOR" },
      },
    ],
  },
  processing_mode: "automatic",
};
const approved = (over: Record<string, unknown> = {}) => ({
  ...pixReply,
  status: "processed",
  status_detail: "accredited",
  total_paid_amount: "30.00",
  ...over,
});

describe("adaptador Mercado Pago (API de Orders)", () => {
  it("cria Pix como order com idempotência, referência, valor em texto e validade em duração", async () => {
    const f = vi.fn().mockResolvedValue(json(pixReply, 201));
    const gw = createMercadoPago(f, env, () => now);
    const p = await gw.createPix("tok", {
      chargeId: "charge-1",
      amountCents: 3000,
      description: "Sinal · Studio",
      payerEmail: "ana@exemplo.com",
      expiresAt: new Date("2026-12-04T14:00:00Z"),
    });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://api.mercadopago.com/v1/orders");
    expect(init.headers["X-Idempotency-Key"]).toMatch(/^charge-1:pix:[0-9a-f]{10}:1440$/);
    expect(init.headers.Authorization).toBe("Bearer tok");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({
      type: "online",
      processing_mode: "automatic",
      total_amount: "30.00",
      external_reference: "charge-1",
      payer: { email: "ana@exemplo.com" },
    });
    expect(body.expiration_time).toBeUndefined();
    expect(body.transactions.payments[0]).toEqual({
      amount: "30.00",
      payment_method: { id: "pix", type: "bank_transfer" },
      expiration_time: "PT1440M",
    });
    expect(p).toMatchObject({
      id: "ORD01HRYFWNYRE1MR1E60MW3X0T2P",
      status: "pending",
      amountCents: 3000,
      currency: "BRL",
      method: "pix",
      pixQr: "000201...",
      pixQrBase64: "iVBOR",
    });
    expect(p.collectorId).toBeUndefined();
  });

  it("Pix nunca vale menos de 30 min", async () => {
    const f = vi.fn().mockResolvedValue(json(pixReply, 201));
    await createMercadoPago(f, env, () => now).createPix("tok", {
      chargeId: "c",
      amountCents: 1000,
      description: "x",
      payerEmail: "a@b.com",
      expiresAt: new Date(now.getTime() + 5 * 60_000),
    });
    expect(JSON.parse(f.mock.calls[0][1].body).transactions.payments[0].expiration_time).toBe("PT30M");
  });

  it("cartão vai à vista e com token do Brick", async () => {
    const f = vi.fn().mockResolvedValue(json(approved()));
    const p = await createMercadoPago(f, env).createCard("tok", {
      chargeId: "charge-1",
      amountCents: 3000,
      description: "Sinal",
      cardToken: "cardtoken123456",
      paymentMethodId: "visa",
      payerEmail: "ana@exemplo.com",
    });
    const body = JSON.parse(f.mock.calls[0][1].body);
    expect(body.transactions.payments[0].payment_method).toEqual({
      id: "visa",
      type: "credit_card",
      token: "cardtoken123456",
      installments: 1,
    });
    expect(f.mock.calls[0][1].headers["X-Idempotency-Key"]).toBe("charge-1:card:cardtoken123");
    expect(p).toMatchObject({ status: "approved" });
  });

  it("lê a order: aprovada vale o que entrou; estornos e falhas viram o status da porta", async () => {
    const f = vi.fn().mockResolvedValue(json(approved({ total_paid_amount: "29.90" })));
    const gw = createMercadoPago(f, env);
    expect(await gw.getPayment("tok", "ORD01HRYFWNYRE1MR1E60MW3X0T2P")).toMatchObject({
      amountCents: 2990,
      status: "approved",
      externalReference: "charge-1",
    });
    expect(f.mock.calls[0][0]).toBe("https://api.mercadopago.com/v1/orders/ORD01HRYFWNYRE1MR1E60MW3X0T2P");
    const cases: [string, string, string][] = [
      ["refunded", "refunded", "refunded"],
      ["charged_back", "settled", "charged_back"],
      ["canceled", "expired", "cancelled"],
      ["failed", "failed", "rejected"],
      ["processing", "in_process", "pending"],
    ];
    for (const [status, status_detail, want] of cases) {
      f.mockResolvedValueOnce(json(approved({ status, status_detail })));
      expect((await gw.getPayment("tok", "ORD1")).status).toBe(want);
    }
  });

  it("id de order estranho nem chega à API", async () => {
    const f = vi.fn();
    await expect(createMercadoPago(f, env).getPayment("tok", "../users/me")).rejects.toThrow();
    expect(f).not.toHaveBeenCalled();
  });

  it("401 vira MpAuthError", async () => {
    const f = vi.fn().mockResolvedValue(json({ message: "invalid" }, 401));
    await expect(createMercadoPago(f, env).getPayment("tok", "1")).rejects.toBeInstanceOf(MpAuthError);
  });

  it("cancela a order com chave de idempotência própria e sem repassar o corpo do erro", async () => {
    const f = vi.fn().mockResolvedValue(json({ ...pixReply, status: "canceled", status_detail: "canceled_transaction" }));
    expect((await createMercadoPago(f, env).cancelOrder("tok", "ORD1")).status).toBe("cancelled");
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://api.mercadopago.com/v1/orders/ORD1/cancel");
    expect(init.method).toBe("POST");
    expect(init.headers["X-Idempotency-Key"]).toBe("ORD1:cancel");
    const denied = vi.fn().mockResolvedValue(json({}, 401));
    await expect(createMercadoPago(denied, env).cancelOrder("tok", "ORD1")).rejects.toBeInstanceOf(MpAuthError);
    const broken = vi.fn().mockResolvedValue(json({ message: "ana@x.com" }, 500));
    await expect(createMercadoPago(broken, env).cancelOrder("tok", "ORD1")).rejects.toMatchObject({
      name: "MpApiError",
      message: "mercadopago_http_500",
    });
  });

  it("troca o código com PKCE, modo teste e validade", async () => {
    const f = vi.fn().mockResolvedValue(
      json({
        access_token: "AT",
        refresh_token: "RT",
        public_key: "PK",
        user_id: 777,
        live_mode: false,
        expires_in: 15552000,
      }),
    );
    const t = await createMercadoPago(f, env, () => now).exchangeCode({
      code: "c",
      codeVerifier: "v",
      redirectUri: "https://x/cb",
    });
    const body = JSON.parse(f.mock.calls[0][1].body);
    expect(body).toMatchObject({
      grant_type: "authorization_code",
      code: "c",
      code_verifier: "v",
      test_token: "true",
      client_id: "app-1",
    });
    expect(t).toMatchObject({ accessToken: "AT", refreshToken: "RT", userId: "777", liveMode: false });
    expect(t.expiresAt.toISOString()).toBe("2027-06-01T14:00:00.000Z");
  });

  it("monta a URL de autorização com S256", () => {
    const u = new URL(
      createMercadoPago(vi.fn(), env).authorizeUrl({ state: "s", codeChallenge: "cc", redirectUri: "https://x/cb" }),
    );
    expect(u.origin + u.pathname).toBe("https://auth.mercadopago.com/authorization");
    expect(Object.fromEntries(u.searchParams)).toMatchObject({
      client_id: "app-1",
      state: "s",
      code_challenge: "cc",
      code_challenge_method: "S256",
      platform_id: "mp",
    });
  });
});
