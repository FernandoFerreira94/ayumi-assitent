// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createMercadoPago } from "@/features/payments/mercadopago";
import { MpAuthError } from "@/features/payments/gateway";

const env = { MP_CLIENT_ID: "app-1", MP_CLIENT_SECRET: "sec", MP_SANDBOX: "true" };
const now = new Date("2026-12-03T14:00:00Z");
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const pixReply = {
  id: 123456,
  status: "pending",
  transaction_amount: 30,
  currency_id: "BRL",
  external_reference: "charge-1",
  collector_id: 777,
  payment_method_id: "pix",
  point_of_interaction: { transaction_data: { qr_code: "000201...", qr_code_base64: "iVBOR" } },
};

describe("adaptador Mercado Pago", () => {
  it("cria Pix com idempotência, referência e valor em reais", async () => {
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
    expect(url).toBe("https://api.mercadopago.com/v1/payments");
    expect(init.headers["X-Idempotency-Key"]).toBe("charge-1");
    expect(init.headers.Authorization).toBe("Bearer tok");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ transaction_amount: 30, payment_method_id: "pix", external_reference: "charge-1" });
    expect(body.date_of_expiration).toBe("2026-12-04T14:00:00.000+00:00");
    expect(p).toMatchObject({
      id: "123456",
      amountCents: 3000,
      collectorId: "777",
      method: "pix",
      pixQr: "000201...",
      pixQrBase64: "iVBOR",
    });
  });

  it("cartão vai à vista e com token do Brick", async () => {
    const f = vi.fn().mockResolvedValue(json({ ...pixReply, status: "approved", payment_method_id: "visa" }));
    const p = await createMercadoPago(f, env).createCard("tok", {
      chargeId: "charge-1",
      amountCents: 3000,
      description: "Sinal",
      cardToken: "cardtoken123456",
      paymentMethodId: "visa",
      payerEmail: "ana@exemplo.com",
    });
    const body = JSON.parse(f.mock.calls[0][1].body);
    expect(body).toMatchObject({ installments: 1, token: "cardtoken123456", payment_method_id: "visa" });
    expect(f.mock.calls[0][1].headers["X-Idempotency-Key"]).toBe("charge-1:card:cardtoken123");
    expect(p).toMatchObject({ status: "approved", method: "cartao" });
  });

  it("lê o pagamento convertendo valor e conta", async () => {
    const f = vi.fn().mockResolvedValue(json({ ...pixReply, transaction_amount: 29.9, status: "approved" }));
    const p = await createMercadoPago(f, env).getPayment("tok", "123456");
    expect(p).toMatchObject({
      amountCents: 2990,
      status: "approved",
      collectorId: "777",
      externalReference: "charge-1",
    });
  });

  it("id de pagamento estranho nem chega à API", async () => {
    const f = vi.fn();
    await expect(createMercadoPago(f, env).getPayment("tok", "../users/me")).rejects.toThrow();
    expect(f).not.toHaveBeenCalled();
  });

  it("401 vira MpAuthError", async () => {
    const f = vi.fn().mockResolvedValue(json({ message: "invalid" }, 401));
    await expect(createMercadoPago(f, env).getPayment("tok", "1")).rejects.toBeInstanceOf(MpAuthError);
  });

  it("troca o código com PKCE, modo teste e validade", async () => {
    const f = vi
      .fn()
      .mockResolvedValue(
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
