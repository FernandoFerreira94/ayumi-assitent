// @vitest-environment node
import { createHmac } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";
import { MpApiError, type BillingGateway, type MpAuthorizedPayment, type MpPreapproval } from "@/features/billing/gateway";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const secret = "whsec-billing-teste";
const env = { BILLING_ENABLED: "true", MP_BILLING_WEBHOOK_SECRET: secret };
const NEXT = new Date("2027-01-07T12:00:00Z");

d("webhook de assinaturas do Mercado Pago (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let wh: typeof import("@/features/billing/webhook");
  let A: string;

  const sub = async (
    status: string,
    o: { mp?: string | null; replaces?: string | null } = {},
  ): Promise<string> => {
    const [{ id }] = await admin`insert into billing_subscriptions
      (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id, replaces_id)
      values (${A}, 'individual', 'month', ${status}, 3990, ${o.mp ?? null}, ${o.replaces ?? null})
      returning id`;
    return id;
  };
  const pre = (ref: string | null, o: Partial<MpPreapproval> = {}): MpPreapproval => ({
    id: "pre-1",
    status: "authorized",
    externalReference: ref,
    amountCents: 3990,
    currency: "BRL",
    interval: "month",
    nextPaymentAt: NEXT,
    ...o,
  });
  const ap = (o: Partial<MpAuthorizedPayment> = {}): MpAuthorizedPayment => ({
    id: "ap-1",
    preapprovalId: "pre-1",
    status: "processed",
    paymentStatus: "approved",
    paymentId: "pay-1",
    amountCents: 3990,
    paidAt: new Date("2026-12-07T12:00:00Z"),
    ...o,
  });
  const gwWith = (p?: MpPreapproval, a?: MpAuthorizedPayment) =>
    ({
      getPreapproval: vi.fn().mockResolvedValue(p),
      getAuthorizedPayment: vi.fn().mockResolvedValue(a),
      cancelPreapproval: vi.fn().mockResolvedValue(undefined),
      updatePreapprovalAmount: vi.fn().mockResolvedValue(undefined),
      pausePreapproval: vi.fn().mockResolvedValue(undefined),
      resumePreapproval: vi.fn().mockResolvedValue(undefined),
      refundPayment: vi.fn(),
      createPreapproval: vi.fn(),
      createPackCheckout: vi.fn(),
      getPayment: vi.fn(),
      findPayments: vi.fn(),
      listAuthorizedPayments: vi.fn(),
    }) satisfies BillingGateway;

  const request = (
    o: { topic?: string; dataId?: string; requestId?: string; secretUsed?: string } = {},
  ): Request => {
    const topic = o.topic ?? "subscription_preapproval";
    const dataId = o.dataId ?? "pre-1";
    const ts = String(Math.floor(Date.now() / 1000));
    const rid = o.requestId ?? `req-${Math.random()}`;
    const id = /^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId;
    const v1 = createHmac("sha256", o.secretUsed ?? secret)
      .update(`id:${id};request-id:${rid};ts:${ts};`)
      .digest("hex");
    return new Request(`https://app.test/api/billing/mercadopago?data.id=${dataId}&type=${topic}`, {
      method: "POST",
      headers: { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": rid, "content-type": "application/json" },
      body: JSON.stringify({ type: topic, action: "updated", data: { id: dataId } }),
    });
  };
  const row = async (id: string) => (await admin`select * from billing_subscriptions where id = ${id}`)[0];
  const events = () => admin`select * from billing_events`;

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    wh = await import("@/features/billing/webhook");
  });
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    await admin`truncate billing_events`;
    [{ id: A }] = await admin`insert into tenants (name) values ('Estúdio A') returning id`;
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin`truncate billing_events`;
    await admin.end();
  });

  it("assinatura inválida: 401 e nada lido nem gravado", async () => {
    const gw = gwWith(pre(null));
    expect(await wh.handleBillingWebhook(request({ secretUsed: "outro" }), gw, env)).toEqual({ status: 401 });
    expect(gw.getPreapproval).not.toHaveBeenCalled();
    expect(await events()).toHaveLength(0);
  });

  it("chave desligada: 200 disabled sem tocar no banco nem na API", async () => {
    const id = await sub("pending");
    const gw = gwWith(pre(id));
    const r = await wh.handleBillingWebhook(request(), gw, { MP_BILLING_WEBHOOK_SECRET: secret });
    expect(r).toEqual({ status: 200, result: "disabled" });
    expect(gw.getPreapproval).not.toHaveBeenCalled();
    expect(await events()).toHaveLength(0);
    expect((await row(id)).status).toBe("pending");
  });

  it("só a chave do cadastro ligada: aviso de preapproval autorizada ativa", async () => {
    const id = await sub("pending");
    const only = { BILLING_CHECKOUT_ENABLED: "true", MP_BILLING_WEBHOOK_SECRET: secret };
    const r = await wh.handleBillingWebhook(request(), gwWith(pre(id)), only);
    expect(r).toEqual({ status: 200, result: "activated" });
    expect((await row(id)).status).toBe("active");
  });

  it("subscription_preapproval ativa a assinatura relendo na API e marca processed_at", async () => {
    const id = await sub("pending");
    const gw = gwWith(pre(id));
    const r = await wh.handleBillingWebhook(request({ requestId: "r1" }), gw, env);
    expect(r).toEqual({ status: 200, result: "activated" });
    expect(gw.getPreapproval).toHaveBeenCalledWith("pre-1");
    const s = await row(id);
    expect(s.status).toBe("active");
    expect(s.mp_preapproval_id).toBe("pre-1");
    const ev = await events();
    expect(ev).toHaveLength(1);
    expect(ev[0].id).toBe("billing:subscription_preapproval:r1");
    expect(ev[0].processed_at).not.toBeNull();
  });

  it("aviso repetido (mesmo x-request-id) responde duplicate sem reler a API", async () => {
    const id = await sub("pending");
    const gw = gwWith(pre(id));
    await wh.handleBillingWebhook(request({ requestId: "r1" }), gw, env);
    const again = await wh.handleBillingWebhook(request({ requestId: "r1" }), gw, env);
    expect(again).toEqual({ status: 200, result: "duplicate" });
    expect(gw.getPreapproval).toHaveBeenCalledTimes(1);
    expect(await events()).toHaveLength(1);
  });

  it.each([
    ["valor diferente", { amountCents: 100 }],
    ["moeda errada", { currency: "USD" }],
    ["intervalo trocado", { interval: "year" as const }],
  ])("%s: 200 ignored e a linha segue pending", async (_n, over) => {
    const id = await sub("pending");
    const r = await wh.handleBillingWebhook(request(), gwWith(pre(id, over)), env);
    expect(r).toEqual({ status: 200, result: "ignored" });
    expect((await row(id)).status).toBe("pending");
  });

  it("external_reference desconhecido: 200 ignored e a linha segue pending", async () => {
    const id = await sub("pending");
    const stranger = "11111111-1111-4111-8111-111111111111";
    const r = await wh.handleBillingWebhook(request(), gwWith(pre(stranger)), env);
    expect(r).toEqual({ status: 200, result: "ignored" });
    expect((await row(id)).status).toBe("pending");
  });

  it("subscription_authorized_payment grava o pagamento", async () => {
    const id = await sub("active", { mp: "pre-1" });
    const gw = gwWith(undefined, ap());
    const r = await wh.handleBillingWebhook(
      request({ topic: "subscription_authorized_payment", dataId: "ap-1", requestId: "r9" }),
      gw,
      env,
    );
    expect(r.status).toBe(200);
    expect(gw.getAuthorizedPayment).toHaveBeenCalledWith("ap-1");
    const pays = await admin`select * from billing_payments where subscription_id = ${id}`;
    expect(pays).toHaveLength(1);
    expect(pays[0].mp_payment_id).toBe("pay-1");
    expect(pays[0].status).toBe("approved");
    expect((await events())[0].id).toBe("billing:subscription_authorized_payment:r9");
  });

  it("Individual com Agenda automática (7980) é ativada; valor diferente segue ignorado", async () => {
    const [{ id }] = await admin`insert into billing_subscriptions
      (tenant_id, plan_id, interval, status, amount_cents, auto_agenda) values (${A}, 'individual', 'month', 'pending', 7980, true)
      returning id`;
    const bad = gwWith(pre(id, { amountCents: 3990 }));
    expect(await wh.handleBillingWebhook(request({ requestId: "ra" }), bad, env)).toEqual({ status: 200, result: "ignored" });
    expect((await row(id)).status).toBe("pending");
    const good = gwWith(pre(id, { amountCents: 7980 }));
    expect(await wh.handleBillingWebhook(request({ requestId: "rb" }), good, env)).toEqual({ status: 200, result: "activated" });
    expect((await row(id)).status).toBe("active");
  });

  it("cobrança aprovada depois de pending_change: atualiza o valor no MP, aplica a mudança e limpa", async () => {
    const id = await sub("active", { mp: "pre-1" });
    // um dia antes do pagamento do fixture (data fixa): não depende do relógio da máquina
    const requestedAt = new Date(Date.parse("2026-12-07T12:00:00Z") - 86_400_000).toISOString();
    await admin`update billing_subscriptions set pending_change = ${admin.json({ planId: "individual", interval: "month", autoAgenda: false, amountCents: 3000, requestedAt })},
      auto_agenda = true, amount_cents = 3990 where id = ${id}`;
    const gw = gwWith(undefined, ap());
    await wh.handleBillingWebhook(request({ topic: "subscription_authorized_payment", dataId: "ap-1", requestId: "rc" }), gw, env);
    expect(gw.updatePreapprovalAmount).toHaveBeenCalledWith("pre-1", 3000);
    const s = await row(id);
    expect(s).toMatchObject({ amount_cents: 3000, auto_agenda: false, pending_change: null });
  });

  it("se o MP recusar a troca de valor, a mudança segue agendada e o aviso vira 500", async () => {
    const id = await sub("active", { mp: "pre-1" });
    // um dia antes do pagamento do fixture (data fixa): não depende do relógio da máquina
    const requestedAt = new Date(Date.parse("2026-12-07T12:00:00Z") - 86_400_000).toISOString();
    await admin`update billing_subscriptions set pending_change = ${admin.json({ planId: "individual", interval: "month", autoAgenda: false, amountCents: 3000, requestedAt })} where id = ${id}`;
    const gw = gwWith(undefined, ap());
    gw.updatePreapprovalAmount.mockRejectedValue(new MpApiError(500));
    await expect(
      wh.handleBillingWebhook(request({ topic: "subscription_authorized_payment", dataId: "ap-1", requestId: "rd" }), gw, env),
    ).rejects.toBeInstanceOf(MpApiError);
    expect((await row(id)).pending_change).not.toBeNull();
    expect((await row(id)).amount_cents).toBe(3990);
  });

  it("tópico desconhecido é ignorado sem chamar a API", async () => {
    const gw = gwWith(pre(null), ap());
    expect(await wh.handleBillingWebhook(request({ topic: "merchant_order", dataId: "123" }), gw, env)).toEqual({
      status: 200,
      result: "ignored",
    });
    expect(gw.getPreapproval).not.toHaveBeenCalled();
    expect(gw.getAuthorizedPayment).not.toHaveBeenCalled();
    expect(gw.getPayment).not.toHaveBeenCalled();
  });

  const pack = async () =>
    (
      await admin`insert into billing_message_packs (tenant_id, pack_id, messages, amount_cents, status)
        values (${A}, 'msgs_500', 500, 4490, 'pending') returning id`
    )[0].id as string;
  const packStatus = async (id: string) => (await admin`select status from billing_message_packs where id = ${id}`)[0].status;
  const packGw = (externalReference: string) => {
    const gw = gwWith();
    gw.getPayment.mockResolvedValue({
      id: "123",
      status: "approved",
      externalReference,
      amountCents: 4490,
      currency: "BRL",
      collectorId: "111",
      approvedAt: new Date("2026-12-07T12:00:00Z"),
    });
    return gw;
  };
  const payment = (o: { requestId?: string; secretUsed?: string } = {}) =>
    request({ topic: "payment", dataId: "123", ...o });

  it("payment assinado relê o pagamento e aprova o pacote; o reenvio não relê", async () => {
    const id = await pack();
    const gw = packGw(id);
    expect(await wh.handleBillingWebhook(payment({ requestId: "p1" }), gw, env)).toEqual({ status: 200, result: "approved" });
    expect(gw.getPayment).toHaveBeenCalledExactlyOnceWith("123");
    expect(await packStatus(id)).toBe("approved");
    expect(await wh.handleBillingWebhook(payment({ requestId: "p1" }), gw, env)).toEqual({ status: 200, result: "duplicate" });
    expect(await wh.handleBillingWebhook(payment({ requestId: "p2" }), gw, env)).toEqual({ status: 200, result: "unchanged" });
    expect(gw.getPayment).toHaveBeenCalledTimes(2);
  });

  it("payment com assinatura inválida: 401 e o pacote segue pending", async () => {
    const id = await pack();
    const gw = packGw(id);
    expect(await wh.handleBillingWebhook(payment({ secretUsed: "outro" }), gw, env)).toEqual({ status: 401 });
    expect(gw.getPayment).not.toHaveBeenCalled();
    expect(await packStatus(id)).toBe("pending");
  });

  it("pagamento de assinatura no tópico payment é ignorado", async () => {
    const subscription = await sub("active", { mp: "pre-1" });
    const id = await pack();
    const r = await wh.handleBillingWebhook(payment(), packGw(subscription), env);
    expect(r).toEqual({ status: 200, result: "ignored" });
    expect(await packStatus(id)).toBe("pending");
    expect((await row(subscription)).status).toBe("active");
  });

  it("depois de ativar com replaces_id, cancela a antiga no MP só depois do commit", async () => {
    const old = await sub("active", { mp: "old-1" });
    const id = await sub("pending", { replaces: old });
    const gw = gwWith(pre(id));
    let oldStatusAtCancel = "";
    gw.cancelPreapproval.mockImplementation(async () => {
      oldStatusAtCancel = (await row(old)).status;
    });
    const r = await wh.handleBillingWebhook(request(), gw, env);
    expect(r).toEqual({ status: 200, result: "activated" });
    expect(gw.cancelPreapproval).toHaveBeenCalledExactlyOnceWith("old-1");
    expect(oldStatusAtCancel).toBe("canceled");
    expect((await row(id)).status).toBe("active");
  });

  it("falha ao cancelar a antiga no MP: erro (500), aviso não fica tratado e o reenvio cancela", async () => {
    const old = await sub("active", { mp: "old-1" });
    const id = await sub("pending", { replaces: old });
    const gw = gwWith(pre(id));
    gw.cancelPreapproval.mockRejectedValueOnce(new Error("boom"));
    await expect(wh.handleBillingWebhook(request({ requestId: "r9" }), gw, env)).rejects.toThrow("boom");
    expect((await row(id)).status).toBe("active");
    expect((await events())[0].processed_at).toBeNull();
    const r = await wh.handleBillingWebhook(request({ requestId: "r9" }), gw, env);
    expect(r.status).toBe(200);
    expect(gw.cancelPreapproval).toHaveBeenCalledTimes(2);
    expect((await events())[0].processed_at).not.toBeNull();
  });

  it("antiga já cancelada no MP: não chama cancelar de novo", async () => {
    const old = await sub("canceled", { mp: "old-1" });
    const id = await sub("active", { mp: "pre-1", replaces: old });
    const gw = gwWith(pre(id));
    gw.getPreapproval.mockImplementation(async (pid: string) => (pid === "old-1" ? pre(null, { id: "old-1", status: "cancelled" }) : pre(id)));
    await wh.handleBillingWebhook(request(), gw, env);
    expect(gw.cancelPreapproval).not.toHaveBeenCalled();
  });

  it("preapproval que o MP não conhece (404): 200 ignored", async () => {
    const gw = gwWith(pre(null));
    gw.getPreapproval.mockRejectedValue(new MpApiError(404));
    const r = await wh.handleBillingWebhook(request(), gw, env);
    expect(r).toEqual({ status: 200, result: "ignored" });
  });

  it("MP_BILLING_COLLECTOR_ID definido e recebedor diferente: ignorado", async () => {
    const id = await sub("pending");
    const e = { ...env, MP_BILLING_COLLECTOR_ID: "111" };
    const bad = await wh.handleBillingWebhook(request(), gwWith(pre(id, { collectorId: "999" })), e);
    expect(bad).toEqual({ status: 200, result: "ignored" });
    expect((await row(id)).status).toBe("pending");
    const missing = await wh.handleBillingWebhook(request(), gwWith(pre(id)), e);
    expect(missing).toEqual({ status: 200, result: "ignored" });
    const ok = await wh.handleBillingWebhook(request(), gwWith(pre(id, { collectorId: "111" })), e);
    expect(ok).toEqual({ status: 200, result: "activated" });
  });

  it("MP_BILLING_COLLECTOR_ID também vale para a cobrança do ciclo (lê o preapproval dela)", async () => {
    await sub("active", { mp: "pre-1" });
    const e = { ...env, MP_BILLING_COLLECTOR_ID: "111" };
    const gw = gwWith(pre(null, { collectorId: "999" }), ap());
    const r = await wh.handleBillingWebhook(
      request({ topic: "subscription_authorized_payment", dataId: "ap-1" }),
      gw,
      e,
    );
    expect(r).toEqual({ status: 200, result: "ignored" });
    expect(await admin`select 1 from billing_payments`).toHaveLength(0);
  });

  describe("fim do desconto da proposta", () => {
    const requestedAt = "2026-12-01T12:00:00.000Z";
    const full = { planId: "individual", interval: "month", autoAgenda: false, amountCents: 3990, requestedAt, offer: { fullCents: 3990 } };
    const accepted = async () => {
      const id = await sub("active", { mp: "pre-1" });
      await admin`update billing_subscriptions set amount_cents = 3192, pending_change = ${admin.json(full)} where id = ${id}`;
      return id;
    };
    const charge = async (o: Partial<MpAuthorizedPayment> = {}) => {
      const gw = gwWith(undefined, ap({ amountCents: 3192, ...o }));
      const r = await wh.handleBillingWebhook(request({ topic: "subscription_authorized_payment", dataId: "ap-1" }), gw, env);
      return { gw, result: r.result };
    };

    it("primeira cobrança aprovada: o valor cheio volta no MP e na linha", async () => {
      const id = await accepted();
      const { gw } = await charge();
      expect(gw.updatePreapprovalAmount).toHaveBeenCalledWith("pre-1", 3990);
      expect(await row(id)).toMatchObject({ amount_cents: 3990, pending_change: null });
      expect(await admin`select amount_cents from billing_payments`).toEqual([{ amount_cents: 3192 }]);
    });

    it("cobrança recusada segue com desconto; a aprovação seguinte volta ao valor cheio", async () => {
      const id = await accepted();
      expect((await charge({ paymentStatus: "rejected" })).result).toBe("past_due");
      expect(await row(id)).toMatchObject({ status: "past_due", amount_cents: 3192 });
      await charge({ paymentId: "pay-2" });
      expect(await row(id)).toMatchObject({ status: "active", amount_cents: 3990, pending_change: null });
    });

    it("com descida agendada para outra faixa: assume a faixa e o valor da descida", async () => {
      const id = await accepted();
      await admin`update billing_subscriptions set plan_id = 'empresa_2_3', amount_cents = 3192 where id = ${id}`;
      await charge();
      expect(await row(id)).toMatchObject({ plan_id: "individual", amount_cents: 3990, pending_change: null });
    });

    it("estorno da cobrança com desconto depois de o valor voltar: é registrado", async () => {
      const id = await accepted();
      await charge();
      expect((await charge({ paymentStatus: "refunded" })).result).toBe("past_due");
      expect((await admin`select status from billing_payments`)[0].status).toBe("refunded");
      expect((await row(id)).status).toBe("past_due");
    });

    it("cobrança nova com valor diferente continua ignorada", async () => {
      await accepted();
      expect((await charge({ amountCents: 100 })).result).toBe("ignored");
    });
  });

  it("cobrança recusada chama o push injetado depois do commit", async () => {
    const id = await sub("active", { mp: "pre-1" });
    const notifyPastDue = vi.fn().mockResolvedValue(undefined);
    const gw = gwWith(undefined, ap({ paymentStatus: "rejected" }));
    const r = await wh.handleBillingWebhook(
      request({ topic: "subscription_authorized_payment", dataId: "ap-1" }),
      gw,
      env,
      new Date(),
      { notifyPastDue },
    );
    expect(r).toEqual({ status: 200, result: "past_due" });
    expect(notifyPastDue).toHaveBeenCalledExactlyOnceWith(A);
    expect((await row(id)).status).toBe("past_due");
  });

  it("erro inesperado propaga (rota responde 500) e o evento fica sem processed_at", async () => {
    const id = await sub("pending");
    const gw = gwWith(pre(id));
    gw.getPreapproval.mockRejectedValue(new Error("MP fora do ar"));
    await expect(wh.handleBillingWebhook(request({ requestId: "r5" }), gw, env)).rejects.toThrow();
    const ev = await events();
    expect(ev).toHaveLength(1);
    expect(ev[0].processed_at).toBeNull();
    // o reenvio do MP (mesmo x-request-id) é tratado de novo
    const ok = await wh.handleBillingWebhook(request({ requestId: "r5" }), gwWith(pre(id)), env);
    expect(ok.result).toBe("activated");
  });
});
