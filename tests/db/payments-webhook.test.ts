// @vitest-environment node
import { createHmac } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MpPayment, PaymentGateway } from "@/features/payments/gateway";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const secret = "whsec-teste";
const env = { MP_ENABLED: "true", MP_WEBHOOK_SECRET: secret };

d("webhook e reconciliação do Mercado Pago", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, cli: string, svc: string, appt: string, chargeId: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let ch: typeof import("@/features/payments/charges");
  let wh: typeof import("@/features/payments/webhook");
  let sync: typeof import("@/features/payments/sync-run");

  const payment = (over: Partial<MpPayment> = {}): MpPayment => ({
    id: "ORD9001",
    status: "approved",
    amountCents: 3000,
    currency: "BRL",
    externalReference: chargeId,
    collectorId: "777",
    method: "pix",
    ...over,
  });
  const gwWith = (p: MpPayment) => ({ getPayment: vi.fn().mockResolvedValue(p) }) as unknown as PaymentGateway;
  const request = (
    opts: {
      userId?: number;
      requestId?: string;
      secretUsed?: string;
      type?: string;
      action?: string;
      queryId?: string;
    } = {},
  ) => {
    const ts = String(Math.floor(Date.now() / 1000));
    const rid = opts.requestId ?? `req-${Math.random()}`;
    const v1 = createHmac("sha256", opts.secretUsed ?? secret)
      .update(`id:ord9001;request-id:${rid};ts:${ts};`)
      .digest("hex");
    return new Request(`https://app.test/api/payments/mercadopago?data.id=${opts.queryId ?? "ORD9001"}&type=order`, {
      method: "POST",
      headers: { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": rid, "content-type": "application/json" },
      body: JSON.stringify({
        type: opts.type ?? "order",
        action: opts.action ?? "order.processed",
        user_id: opts.userId ?? 777,
        data: { id: "ORD9001" },
      }),
    });
  };
  const ledgerCount = async () =>
    (await admin`select count(*)::int n from client_ledger where external_id like 'mp:%'`)[0].n;

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ch = await import("@/features/payments/charges");
    wh = await import("@/features/payments/webhook");
    sync = await import("@/features/payments/sync-run");
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    await admin`truncate payment_events`;
    [{ id: T }] = await admin`insert into tenants (name, deposit_mode) values ('Studio','mercadopago') returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana','+5511977770003') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Unha',60,8000) returning id`;
    [{ id: appt }] =
      await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status,deposit_requested_cents)
      values (${T},${cli},${svc},8000,now() + interval '5 days',now() + interval '5 days 1 hour','pending_confirmation',3000) returning id`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,live_mode,expires_at)
      values (${T},'777','TEST-token',false,now() + interval '100 days')`;
    chargeId = (await withTenant(T, (tx) => ch.openCharge(tx, appt)))!.id;
  });
  afterAll(async () => admin.end());

  it("aviso assinado confirma; o mesmo aviso de novo não duplica", async () => {
    const gw = gwWith(payment());
    expect(await wh.handleMpWebhook(request({ requestId: "r1" }), gw, env)).toEqual({
      status: 200,
      result: "confirmed",
    });
    expect(await wh.handleMpWebhook(request({ requestId: "r1" }), gw, env)).toEqual({
      status: 200,
      result: "duplicate",
    });
    expect(await wh.handleMpWebhook(request({ requestId: "r2" }), gw, env)).toEqual({
      status: 200,
      result: "duplicate",
    });
    expect(await ledgerCount()).toBe(1);
    expect((gw.getPayment as ReturnType<typeof vi.fn>).mock.calls[0]).toEqual(["TEST-token", "ORD9001"]);
  });

  it("id minúsculo na URL (como o Mercado Pago manda): busca a order pelo id original do corpo", async () => {
    const gw = gwWith(payment());
    await wh.handleMpWebhook(request({ queryId: "ord9001" }), gw, env);
    expect((gw.getPayment as ReturnType<typeof vi.fn>).mock.calls[0]).toEqual(["TEST-token", "ORD9001"]);
  });

  it("assinatura errada: 401 e nada gravado", async () => {
    const gw = gwWith(payment());
    expect((await wh.handleMpWebhook(request({ secretUsed: "outro" }), gw, env)).status).toBe(401);
    expect(gw.getPayment).not.toHaveBeenCalled();
    expect(await ledgerCount()).toBe(0);
  });

  it("aviso 'payment' legado da mesma compra só é respondido (quem confirma é o da order)", async () => {
    const gw = gwWith(payment());
    expect(await wh.handleMpWebhook(request({ type: "payment", action: "payment.updated" }), gw, env)).toEqual({
      status: 200,
      result: "ignored",
    });
    expect(gw.getPayment).not.toHaveBeenCalled();
  });

  it("conta desconhecida é ignorada sem chamar a API", async () => {
    const gw = gwWith(payment());
    expect(await wh.handleMpWebhook(request({ userId: 888 }), gw, env)).toEqual({
      status: 200,
      result: "unknown_account",
    });
    expect(gw.getPayment).not.toHaveBeenCalled();
  });

  it("desvinculou no Mercado Pago: desconecta e volta ao Pix próprio", async () => {
    const r = await wh.handleMpWebhook(
      request({ type: "mp-connect", action: "application.deauthorized" }),
      gwWith(payment()),
      env,
    );
    expect(r).toEqual({ status: 200, result: "disconnected" });
    expect((await admin`select deposit_mode from tenants where id = ${T}`)[0].deposit_mode).toBe("pix_key");
  });

  it("reconciliação confirma sem aviso e vence o que passou do prazo", async () => {
    await admin`update payments_online set mp_payment_id = 'ORD9001', created_at = now() - interval '10 minutes' where id = ${chargeId}`;
    expect(await sync.runPaymentsSync(gwWith(payment()))).toMatchObject({ checked: 1, confirmed: 1 });
    expect(await ledgerCount()).toBe(1);

    const [{ id: a2 }] =
      await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status,deposit_requested_cents)
      values (${T},${cli},${svc},8000,now() + interval '6 days',now() + interval '6 days 1 hour','pending_confirmation',3000) returning id`;
    const c2 = (await withTenant(T, (tx) => ch.openCharge(tx, a2)))!;
    await admin`update payments_online set expires_at = now() - interval '1 minute', created_at = now() - interval '1 day' where id = ${c2.id}`;
    expect(await sync.runPaymentsSync(gwWith(payment({ status: "pending" })))).toMatchObject({ expired: 1 });
    expect((await admin`select status from payments_online where id = ${c2.id}`)[0].status).toBe("expired");
  });
});
