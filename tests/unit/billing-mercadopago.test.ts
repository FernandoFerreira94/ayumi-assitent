// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createMercadoPagoBilling } from "@/features/billing/mercadopago-billing";
import { forTransaction } from "@/features/billing/gateway";
import { MpApiError, MpAuthError } from "@/features/payments/gateway";

const tokens = { get: async () => ({ token: "TOKEN-1", source: "env" as const }), refused: async () => {} };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function setup(reply: Response) {
  const fetchFn = vi.fn(async () => reply);
  return { fetchFn, gw: createMercadoPagoBilling({}, fetchFn as unknown as typeof fetch, tokens) };
}
const lastCall = (f: ReturnType<typeof vi.fn>) => {
  const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
  return { url, init, body: init.body ? JSON.parse(String(init.body)) : undefined, headers: init.headers as Record<string, string> };
};

describe("createPreapproval", () => {
  const input = {
    subscriptionId: "sub-1",
    reason: "Plano Individual",
    payerEmail: "a@b.com",
    amountCents: 4990,
    interval: "month" as const,
    backUrl: "https://app.test/plano",
  };

  it("envia a assinatura mensal e devolve id e init_point", async () => {
    const { fetchFn, gw } = setup(json({ id: "mp-1", init_point: "https://mp.test/checkout" }, 201));
    const r = await gw.createPreapproval(input);
    const c = lastCall(fetchFn);
    expect(r).toEqual({ id: "mp-1", initPoint: "https://mp.test/checkout" });
    expect(c.url).toBe("https://api.mercadopago.com/preapproval");
    expect(c.init.method).toBe("POST");
    expect(c.headers.Authorization).toBe("Bearer TOKEN-1");
    expect(c.headers["X-Idempotency-Key"]).toBe("sub-1");
    expect(c.body).toMatchObject({
      status: "pending",
      external_reference: "sub-1",
      payer_email: "a@b.com",
      reason: "Plano Individual",
      back_url: "https://app.test/plano",
      auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: "49.90", currency_id: "BRL" },
    });
    expect(c.body.auto_recurring).not.toHaveProperty("start_date");
  });

  it("anual usa 12 meses e start_date só quando há startAt", async () => {
    const { fetchFn, gw } = setup(json({ id: "mp-2", init_point: "x" }, 201));
    await gw.createPreapproval({ ...input, interval: "year", startAt: new Date("2027-01-10T12:00:00Z") });
    const { body } = lastCall(fetchFn);
    expect(body.auto_recurring.frequency).toBe(12);
    expect(body.auto_recurring.start_date).toBe("2027-01-10T12:00:00.000Z");
  });
});

describe("getPreapproval", () => {
  it("converte reais em centavos e a data em Date", async () => {
    const { fetchFn, gw } = setup(
      json({
        id: "mp-1",
        status: "authorized",
        external_reference: "sub-1",
        collector_id: 123456,
        next_payment_date: "2027-01-10T12:00:00.000-03:00",
        auto_recurring: { frequency: 12, frequency_type: "months", transaction_amount: 499.9, currency_id: "BRL" },
      }),
    );
    const r = await gw.getPreapproval("mp-1");
    expect(lastCall(fetchFn).url).toBe("https://api.mercadopago.com/preapproval/mp-1");
    expect(r).toMatchObject({
      id: "mp-1",
      status: "authorized",
      externalReference: "sub-1",
      amountCents: 49990,
      currency: "BRL",
      interval: "year",
      collectorId: "123456",
    });
    expect(r.nextPaymentAt).toEqual(new Date("2027-01-10T15:00:00.000Z"));
  });

  it("lê a data de início da assinatura", async () => {
    const { gw } = setup(json({ id: "mp-1", status: "pending", auto_recurring: { start_date: "2027-01-08T00:00:00.000-03:00" } }));
    expect((await gw.getPreapproval("mp-1")).startAt).toEqual(new Date("2027-01-08T03:00:00.000Z"));
  });

  it("sem next_payment_date devolve null e mensal", async () => {
    const { gw } = setup(
      json({ id: "mp-1", status: "pending", auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: 10, currency_id: "BRL" } }),
    );
    const r = await gw.getPreapproval("mp-1");
    expect(r.nextPaymentAt).toBeNull();
    expect(r.externalReference).toBeNull();
    expect(r.collectorId).toBeUndefined();
    expect(r.interval).toBe("month");
  });

  it.each(["../x", "a/b", "", "a b", "x".repeat(65)])("recusa id inválido %j antes de chamar a API", async (id) => {
    const { fetchFn, gw } = setup(json({}));
    await expect(gw.getPreapproval(id)).rejects.toBeInstanceOf(MpApiError);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("listAuthorizedPayments", () => {
  it("busca as cobranças da assinatura e lê cada uma", async () => {
    const { fetchFn, gw } = setup(
      json({
        results: [
          {
            id: 777,
            preapproval_id: "mp-1",
            status: "processed",
            transaction_amount: 33.91,
            debit_date: "2026-12-10T10:00:00.000-03:00",
            payment: { id: 123456, status: "approved" },
          },
        ],
      }),
    );
    const r = await gw.listAuthorizedPayments("mp-1");
    expect(lastCall(fetchFn).url).toBe("https://api.mercadopago.com/authorized_payments/search?preapproval_id=mp-1&limit=15");
    expect(r).toEqual([
      expect.objectContaining({ id: "777", preapprovalId: "mp-1", paymentStatus: "approved", paymentId: "123456", amountCents: 3391 }),
    ]);
  });

  it("recusa id inválido sem chamar a API", async () => {
    const { fetchFn, gw } = setup(json({ results: [] }));
    await expect(gw.listAuthorizedPayments("a&b")).rejects.toBeInstanceOf(MpApiError);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("getAuthorizedPayment", () => {
  it("lê o pagamento da cobrança", async () => {
    const { fetchFn, gw } = setup(
      json({
        id: 777,
        preapproval_id: "mp-1",
        status: "processed",
        transaction_amount: 49.9,
        debit_date: "2026-12-10T10:00:00.000-03:00",
        payment: { id: 123456, status: "approved", status_detail: "accredited" },
      }),
    );
    const r = await gw.getAuthorizedPayment("777");
    expect(lastCall(fetchFn).url).toBe("https://api.mercadopago.com/authorized_payments/777");
    expect(r).toEqual({
      id: "777",
      preapprovalId: "mp-1",
      status: "processed",
      paymentStatus: "approved",
      statusDetail: "accredited",
      paymentId: "123456",
      amountCents: 4990,
      paidAt: new Date("2026-12-10T13:00:00.000Z"),
    });
  });

  it("sem pagamento ainda fica pending e sem paidAt", async () => {
    const { gw } = setup(json({ id: 8, preapproval_id: "mp-1", status: "scheduled", transaction_amount: 10 }));
    const r = await gw.getAuthorizedPayment("8");
    expect(r).toMatchObject({ paymentStatus: "pending", paymentId: null, paidAt: null });
  });

  it.each([
    ["rejected", "rejected"],
    ["refunded", "refunded"],
    ["charged_back", "charged_back"],
    ["cancelled", "cancelled"],
    ["in_process", "pending"],
  ])("status %s do pagamento vira %s", async (mp, ours) => {
    const { gw } = setup(json({ id: 8, preapproval_id: "mp-1", status: "processed", transaction_amount: 10, payment: { id: 1, status: mp } }));
    expect((await gw.getAuthorizedPayment("8")).paymentStatus).toBe(ours);
  });

  it("recusa id inválido", async () => {
    const { gw } = setup(json({}));
    await expect(gw.getAuthorizedPayment("../1")).rejects.toBeInstanceOf(MpApiError);
  });
});

describe("cancelPreapproval", () => {
  it("faz PUT com status cancelled", async () => {
    const { fetchFn, gw } = setup(json({ id: "mp-1", status: "cancelled" }));
    await gw.cancelPreapproval("mp-1");
    const c = lastCall(fetchFn);
    expect(c.url).toBe("https://api.mercadopago.com/preapproval/mp-1");
    expect(c.init.method).toBe("PUT");
    expect(c.body).toEqual({ status: "cancelled" });
  });
});

describe("updatePreapprovalAmount", () => {
  it("faz PUT só com o novo valor em reais", async () => {
    const { fetchFn, gw } = setup(json({ id: "mp-1" }));
    await gw.updatePreapprovalAmount("mp-1", 7980);
    const c = lastCall(fetchFn);
    expect(c.url).toBe("https://api.mercadopago.com/preapproval/mp-1");
    expect(c.init.method).toBe("PUT");
    expect(c.body).toEqual({ auto_recurring: { transaction_amount: "79.80", currency_id: "BRL" } });
  });

  it("recusa id inválido", async () => {
    const { gw } = setup(json({}));
    await expect(gw.updatePreapprovalAmount("../1", 100)).rejects.toBeInstanceOf(MpApiError);
  });
});

describe("pausePreapproval e resumePreapproval", () => {
  it.each([
    ["pausePreapproval", "paused"],
    ["resumePreapproval", "authorized"],
  ] as const)("%s faz PUT só com status %s", async (method, status) => {
    const { fetchFn, gw } = setup(json({ id: "mp-1" }));
    await gw[method]("mp-1");
    const c = lastCall(fetchFn);
    expect(c.url).toBe("https://api.mercadopago.com/preapproval/mp-1");
    expect(c.init.method).toBe("PUT");
    expect(c.body).toEqual({ status });
  });

  it("recusa id inválido e erro do MP vira MpApiError", async () => {
    const { gw } = setup(json({}));
    await expect(gw.pausePreapproval("../1")).rejects.toBeInstanceOf(MpApiError);
    const bad = setup(json({ message: "x" }, 500));
    await expect(bad.gw.resumePreapproval("mp-1")).rejects.toBeInstanceOf(MpApiError);
  });
});

describe("erros", () => {
  it.each([401, 403])("%i vira MpAuthError", async (status) => {
    const { gw } = setup(json({ message: "x" }, status));
    await expect(gw.getPreapproval("mp-1")).rejects.toBeInstanceOf(MpAuthError);
  });

  it("outros status viram MpApiError sem o corpo", async () => {
    const { gw } = setup(json({ message: "dado pessoal fulano@x.com" }, 500));
    const err = await gw.getPreapproval("mp-1").catch((e) => e);
    expect(err).toBeInstanceOf(MpApiError);
    expect(err.status).toBe(500);
    expect(JSON.stringify(err)).not.toContain("fulano");
    expect(err.message).not.toContain("fulano");
  });

  it("sem token configurado vira MpAuthError sem chamar a API", async () => {
    const fetchFn = vi.fn();
    const gw = createMercadoPagoBilling({}, fetchFn as unknown as typeof fetch, { get: async () => null, refused: async () => {} });
    await expect(gw.getPreapproval("mp-1")).rejects.toBeInstanceOf(MpAuthError);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("forTransaction: o token sai antes de a transação abrir", () => {
  const reply = () => json({ id: "pre-1", status: "pending" });

  it("lê o token uma vez só; as chamadas seguintes não voltam ao banco", async () => {
    const get = vi.fn(tokens.get);
    const gw = createMercadoPagoBilling({}, vi.fn(async () => reply()) as unknown as typeof fetch, { ...tokens, get });
    const pinned = await forTransaction(gw);
    expect(get).toHaveBeenCalledTimes(1);
    await pinned.getPreapproval("pre-1");
    await pinned.cancelPreapproval("pre-1").catch(() => {});
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("acesso recusado não espera o registro no banco (ele pede outra conexão)", async () => {
    const refused = vi.fn(() => new Promise<void>(() => {}));
    const fetchFn = vi.fn(async () => json({}, 401)) as unknown as typeof fetch;
    const pinned = await forTransaction(createMercadoPagoBilling({}, fetchFn, { ...tokens, refused }));
    await expect(pinned.getPreapproval("pre-1")).rejects.toBeInstanceOf(MpAuthError);
    expect(refused).toHaveBeenCalledTimes(1);
  });

  it("falha ao ler o token aparece na chamada, como antes; gateway sem token próprio passa direto", async () => {
    const get = vi.fn(async () => Promise.reject(new Error("banco")));
    const pinned = await forTransaction(createMercadoPagoBilling({}, vi.fn() as unknown as typeof fetch, { ...tokens, get }));
    await expect(pinned.getPreapproval("pre-1")).rejects.toThrow("banco");
    const plain = {} as Parameters<typeof forTransaction>[0];
    expect(await forTransaction(plain)).toBe(plain);
  });
});

describe("createPackCheckout", () => {
  const input = {
    packRowId: "row-1",
    title: "500 mensagens",
    amountCents: 4490,
    method: "pix" as const,
    returnUrl: "https://app.test/volta",
    failureUrl: "https://app.test/falhou",
    notificationUrl: "https://app.test/aviso",
    expiresAt: new Date("2026-12-24T12:00:00Z"),
  };
  const created = () => setup(json({ id: "pref-1", init_point: "https://mp.test/pagar" }, 201));
  const excluded = (body: { payment_methods: { excluded_payment_types: { id: string }[] } }) =>
    body.payment_methods.excluded_payment_types.map((t) => t.id);

  it("cria a preferência em reais e devolve o init_point", async () => {
    const { fetchFn, gw } = created();
    expect(await gw.createPackCheckout(input)).toEqual({ url: "https://mp.test/pagar" });
    const c = lastCall(fetchFn);
    expect(c.url).toBe("https://api.mercadopago.com/checkout/preferences");
    expect(c.init.method).toBe("POST");
    expect(c.headers["X-Idempotency-Key"]).toBe("row-1");
    expect(c.body).toMatchObject({
      items: [{ title: "500 mensagens", quantity: 1, currency_id: "BRL", unit_price: 44.9 }],
      external_reference: "row-1",
      notification_url: "https://app.test/aviso",
      back_urls: { success: "https://app.test/volta", pending: "https://app.test/volta", failure: "https://app.test/falhou" },
      auto_return: "approved",
      expires: true,
      expiration_date_to: "2026-12-24T12:00:00.000Z",
      payment_methods: { installments: 1 },
    });
    expect(c.body.items).toHaveLength(1);
  });

  it("pix tira cartão e boleto, e deixa a transferência", async () => {
    const { fetchFn, gw } = created();
    await gw.createPackCheckout(input);
    expect(excluded(lastCall(fetchFn).body)).toEqual(["credit_card", "debit_card", "prepaid_card", "ticket", "atm"]);
  });

  it("cartão tira transferência e boleto, e deixa o crédito", async () => {
    const { fetchFn, gw } = created();
    await gw.createPackCheckout({ ...input, method: "card" });
    expect(excluded(lastCall(fetchFn).body)).toEqual(["bank_transfer", "ticket", "atm"]);
  });
});

describe("getPayment e findPayments", () => {
  const payment = (o: Record<string, unknown> = {}) => ({
    id: 999,
    status: "approved",
    external_reference: "row-1",
    transaction_amount: 44.9,
    currency_id: "BRL",
    collector_id: 123456,
    date_approved: "2026-12-10T10:00:00.000-03:00",
    ...o,
  });

  it.each([44.9, "44.90"])("lê o pagamento com valor %j como 4490 centavos", async (amount) => {
    const { fetchFn, gw } = setup(json(payment({ transaction_amount: amount })));
    const r = await gw.getPayment("999");
    expect(lastCall(fetchFn).url).toBe("https://api.mercadopago.com/v1/payments/999");
    expect(r).toEqual({
      id: "999",
      status: "approved",
      externalReference: "row-1",
      amountCents: 4490,
      currency: "BRL",
      collectorId: "123456",
      approvedAt: new Date("2026-12-10T13:00:00.000Z"),
    });
  });

  it("in_process e status desconhecido ficam pending; sem conta nem data, null", async () => {
    for (const status of ["in_process", "novo_status"]) {
      const { gw } = setup(json(payment({ status, collector_id: null, date_approved: null, external_reference: null })));
      expect(await gw.getPayment("999")).toMatchObject({
        status: "pending",
        collectorId: null,
        approvedAt: null,
        externalReference: null,
      });
    }
  });

  it("recusa id inválido sem chamar a API", async () => {
    const { fetchFn, gw } = setup(json({}));
    await expect(gw.getPayment("../x")).rejects.toBeInstanceOf(MpApiError);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("procura pela referência, do mais novo para o mais antigo", async () => {
    const { fetchFn, gw } = setup(json({ results: [payment(), payment({ id: 998, status: "rejected" })] }));
    const r = await gw.findPayments("row 1&x");
    expect(lastCall(fetchFn).url).toBe(
      "https://api.mercadopago.com/v1/payments/search?external_reference=row%201%26x&sort=date_created&criteria=desc",
    );
    expect(r.map((p) => [p.id, p.status])).toEqual([
      ["999", "approved"],
      ["998", "rejected"],
    ]);
  });
});

describe("refundPayment", () => {
  it("devolve o valor inteiro, com chave de idempotência do pagamento", async () => {
    const { fetchFn, gw } = setup(json({ id: 1 }));
    await gw.refundPayment("123456");
    const call = lastCall(fetchFn);
    expect(call.url).toBe("https://api.mercadopago.com/v1/payments/123456/refunds");
    expect(call.init.method).toBe("POST");
    expect(call.init.body).toBeUndefined();
    expect(call.init.headers).toMatchObject({ "X-Idempotency-Key": "refund-123456" });
  });
});
