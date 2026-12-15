// @vitest-environment node
import { createHmac } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MpPayment, PaymentGateway } from "@/features/payments/gateway";

// WhatsApp simulado: guarda o que sairia pela Evolution
const sent: { to: string; text: string }[] = [];
const wa = { down: false };
type NoticeLike = { kind: import("@/features/messaging/notice").TemplateKey; vars: Record<string, string>; text: string };
const notices = vi.hoisted(() => [] as { kind: string; vars: Record<string, string>; text: string }[]);
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => {
    const p = {
    sendText: async (to: string, text: string) => {
      if (wa.down) throw new Error("rede");
      sent.push({ to, text });
      return { id: `wa${sent.length}` };
    },
  };
    return {
      ...p,
      sendNotice: async (to: string, n: NoticeLike) => {
        (await import("@/features/messaging/notice")).assertNoticeVars(n);
        notices.push(n);
        return p.sendText(to, n.text);
      },
    };
  },
}));

// Sessão logada do estabelecimento (ações do app)
const session = { tenantId: "" };
vi.mock("@/lib/tenant", () => {
  const t = async () => ({ tenantId: session.tenantId });
  return { requireTenant: t, requireWritableTenant: t };
});

// Aviso no celular do responsável simulado
const pushed: { title: string; body: string; url: string }[] = [];
vi.mock("@/features/push/webpush", () => ({
  pushFromEnv: () => ({
    send: async (_sub: unknown, p: { title: string; body: string; url: string }) => {
      pushed.push(p);
    },
  }),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const now = new Date("2030-04-01T15:00:00Z"); // 12h em Brasília

d("sinal pelo Mercado Pago de ponta a ponta (WhatsApp simulado)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, appt: string;
  let booking: typeof import("@/features/messaging/booking-send");
  let pp: typeof import("@/features/payments/pay-page");
  let wh: typeof import("@/features/payments/webhook");

  const order = (chargeId: string, over: Partial<MpPayment> = {}): MpPayment => ({
    id: "ORD9",
    status: "pending",
    amountCents: 3000,
    currency: "BRL",
    externalReference: chargeId,
    method: "pix",
    pixQr: "00020126…",
    pixQrBase64: "iVBOR",
    collectorId: "777",
    ...over,
  });
  const chargeId = async () => (await admin`select id from payments_online where appointment_id = ${appt}`)[0].id;
  const tokenFrom = (text: string) => /\/p\/([A-Za-z0-9_-]{20,64})/.exec(text)?.[1] ?? "";

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    process.env.MP_WEBHOOK_SECRET = "segredo-teste";
    booking = await import("@/features/messaging/booking-send");
    pp = await import("@/features/payments/pay-page");
    wh = await import("@/features/payments/webhook");
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    sent.length = 0;
    pushed.length = 0;
    wa.down = false;
    await admin`truncate tenants cascade`;
    await admin`truncate payment_events`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode, address_city, whatsapp_instance) values ('Studio Yumi','mercadopago','São José dos Campos','yumi') returning id`;
    const [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977770002') returning id`;
    const [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Esmaltação',60,8000) returning id`;
    await admin`insert into "user" (id,name,email) values ('pf1','Dona','pf1@t.test') on conflict do nothing`;
    await admin`insert into push_subscriptions (tenant_id,user_id,endpoint,p256dh,auth) values (${T},'pf1','https://push.test/pf1','k','a')`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,refresh_token,public_key,live_mode,expires_at)
      values (${T},'777','TEST-token','TG-r','TEST-pk',false,${new Date(now.getTime() + 100 * 86_400_000)})`;
    [{ id: appt }] =
      await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status,deposit_requested_cents,created_at)
      values (${T},${cli},${svc},8000,'2030-04-10 17:00Z','2030-04-10 18:00Z','pending_confirmation',3000,${now}) returning id`;
    session.tenantId = T;
  });
  afterAll(async () => {
    delete process.env.MP_ENABLED;
    delete process.env.MP_WEBHOOK_SECRET;
    await admin.end();
  });

  it("agendar manda o link; Pix pago confirma o horário e manda o recibo na hora", async () => {
    expect(await booking.sendBookingMessage(T, appt, now)).toBe("sent");
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toMatch(/Para confirmar, falta só o sinal de R\$\s30,00\./);
    expect(sent[0].text).toContain("Pague por Pix ou cartão: https://app.teste/p/");
    const token = tokenFrom(sent[0].text);
    expect(await pp.loadPayView(token, now)).toMatchObject({ state: "open", amountCents: 3000, restCents: 5000 });

    const id = await chargeId();
    const gw = {
      createPix: vi.fn(async () => order(id)),
      getPayment: vi.fn(async () => order(id, { status: "approved" })),
    } as unknown as PaymentGateway;
    const r = await pp.payByLink(token, { method: "pix", email: "ana@exemplo.com" }, gw, now);
    expect(r).toMatchObject({ ok: true, state: "open" });

    // A cliente pagou e o aviso do Mercado Pago não chegou: a página pergunta e confirma
    expect(await pp.payStatus(token, gw, new Date(now.getTime() + 20_000))).toBe("paid");
    const [a] = await admin`select status, deposit_notice_at from appointments where id = ${appt}`;
    expect(a.status).toBe("confirmed");
    expect(a.deposit_notice_at).toBeNull();
    expect(sent).toHaveLength(2);
    expect(sent[1].to).toBe("+5511977770002");
    expect(sent[1].text).toMatch(/^Recebi seu sinal de R\$\s30,00 ✅\nSeu horário de Esmaltação .* está confirmado\.$/);
    // O responsável recebe o aviso no celular, uma vez
    expect(pushed).toHaveLength(1);
    expect(pushed[0].title).toBe("Ana pagou o sinal 💜");
    expect(pushed[0].body).toMatch(/^R\$\s30,00 por Pix\. Esmaltação .* confirmado\.$/);
    expect(pushed[0].url).toBe("/agenda?d=2030-04-10");

    // Histórico: entrou uma vez no extrato da cliente, ligado ao horário, com o id do Mercado Pago
    const ledger =
      await admin`select amount_cents, method, reason, appointment_id from client_ledger where external_id = 'mp:ORD9'`;
    expect(ledger).toEqual([
      { amount_cents: 3000, method: "pix", reason: "Sinal pelo Mercado Pago", appointment_id: appt },
    ]);
    // O aviso do Mercado Pago que chega depois não duplica nada
    expect(await pp.payStatus(token, gw, new Date(now.getTime() + 60_000))).toBe("paid");
    expect(sent).toHaveLength(2);
  });

  it("pagamento total pelo link quita: confirma, grava paid_at e a forma, e fala em pagamento", async () => {
    const { paymentState } = await import("@/features/appointments/payment");
    await admin`update appointments set deposit_requested_cents = 8000 where id = ${appt}`;
    expect(await booking.sendBookingMessage(T, appt, now)).toBe("sent");
    expect(sent[0].text).toMatch(/Para confirmar, falta só o pagamento de R\$\s80,00\./);
    expect(sent[0].text).not.toMatch(/sinal/i);
    const token = tokenFrom(sent[0].text);
    const id = await chargeId();
    const gw = {
      createPix: vi.fn(async () => order(id, { amountCents: 8000 })),
      getPayment: vi.fn(async () => order(id, { status: "approved", amountCents: 8000 })),
    } as unknown as PaymentGateway;
    await pp.payByLink(token, { method: "pix", email: "ana@exemplo.com" }, gw, now);
    expect(await pp.payStatus(token, gw, new Date(now.getTime() + 20_000))).toBe("paid");
    const [a] = await admin`select status, paid_at, payment_method, starts_at from appointments where id = ${appt}`;
    expect(a).toMatchObject({ status: "confirmed", payment_method: "pix" });
    expect(a.paid_at).toBeInstanceOf(Date);
    expect(paymentState({ paidAt: a.paid_at, startsAt: a.starts_at, status: a.status, paidCents: 8000, priceCents: 8000 })).toBe("advance");
    expect(sent[1].text).toMatch(/^Recebi seu pagamento de R\$\s80,00 ✅/);
    expect(pushed[0].title).toBe("Ana pagou o total 💜");
  });

  it("aviso do Mercado Pago (webhook) confirma e manda o recibo uma vez só", async () => {
    await booking.sendBookingMessage(T, appt, now);
    const token = tokenFrom(sent[0].text);
    const id = await chargeId();
    const gw = {
      createPix: vi.fn(async () => order(id)),
      getPayment: vi.fn(async () => order(id, { status: "approved" })),
    } as unknown as PaymentGateway;
    await pp.payByLink(token, { method: "pix", email: "ana@exemplo.com" }, gw, now);
    const send = async (requestId: string) => {
      const ts = Math.floor(Date.now() / 1000);
      const v1 = createHmac("sha256", "segredo-teste")
        .update(`id:ord9;request-id:${requestId};ts:${ts};`)
        .digest("hex");
      return wh.handleMpWebhook(
        new Request("https://app.teste/api/payments/mercadopago?data.id=ord9&type=order", {
          method: "POST",
          headers: { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": requestId },
          body: JSON.stringify({ type: "order", user_id: 777, data: { id: "ORD9" } }),
        }),
        gw,
        process.env,
      );
    };
    expect(await send("req-1")).toEqual({ status: 200, result: "confirmed" });
    expect(pushed.map((p) => p.title)).toEqual(["Ana pagou o sinal 💜"]);
    expect(await send("req-2")).toEqual({ status: 200, result: "duplicate" });
    expect(sent.filter((m) => m.text.startsWith("Recebi seu sinal"))).toHaveLength(1);
    expect((await admin`select status from appointments where id = ${appt}`)[0].status).toBe("confirmed");
  });
  it("estorno e pagamento fora de hora avisam o responsável no celular", async () => {
    const { createHmac: hmac } = await import("node:crypto");
    await booking.sendBookingMessage(T, appt, now);
    const token = tokenFrom(sent[0].text);
    const id = await chargeId();
    let status: MpPayment["status"] = "approved";
    const gw = {
      createPix: vi.fn(async () => order(id)),
      getPayment: vi.fn(async () => order(id, { status })),
    } as unknown as PaymentGateway;
    await pp.payByLink(token, { method: "pix", email: "ana@exemplo.com" }, gw, now);
    const send = (requestId: string) => {
      const ts = Math.floor(Date.now() / 1000);
      const v1 = hmac("sha256", "segredo-teste").update(`id:ord9;request-id:${requestId};ts:${ts};`).digest("hex");
      return wh.handleMpWebhook(
        new Request("https://app.teste/api/payments/mercadopago?data.id=ord9&type=order", {
          method: "POST",
          headers: { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": requestId },
          body: JSON.stringify({ type: "order", user_id: 777, data: { id: "ORD9" } }),
        }),
        gw,
        process.env,
      );
    };
    await send("r1");
    pushed.length = 0;
    status = "refunded";
    expect(await send("r2")).toEqual({ status: 200, result: "refunded" });
    expect(pushed).toHaveLength(1);
    expect(pushed[0].title).toBe("Sinal de Ana estornado");
    expect(pushed[0].body).toMatch(/saiu do extrato/);
    // Estorno repetido não avisa de novo
    expect(await send("r3")).toEqual({ status: 200, result: "duplicate" });
    expect(pushed).toHaveLength(1);
  });

  it("estorno depois de quitar pelo pedido total: volta a não pago e o aviso diz pagamento", async () => {
    const { createHmac: hmac } = await import("node:crypto");
    await admin`update appointments set deposit_requested_cents = price_cents where id = ${appt}`;
    await booking.sendBookingMessage(T, appt, now);
    const token = tokenFrom(sent[0].text);
    const id = await chargeId();
    let status: MpPayment["status"] = "approved";
    const gw = {
      createPix: vi.fn(async () => order(id, { amountCents: 8000 })),
      getPayment: vi.fn(async () => order(id, { status, amountCents: 8000 })),
    } as unknown as PaymentGateway;
    await pp.payByLink(token, { method: "pix", email: "ana@exemplo.com" }, gw, now);
    const send = (requestId: string) => {
      const ts = Math.floor(Date.now() / 1000);
      const v1 = hmac("sha256", "segredo-teste").update(`id:ord9;request-id:${requestId};ts:${ts};`).digest("hex");
      return wh.handleMpWebhook(
        new Request("https://app.teste/api/payments/mercadopago?data.id=ord9&type=order", {
          method: "POST",
          headers: { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": requestId },
          body: JSON.stringify({ type: "order", user_id: 777, data: { id: "ORD9" } }),
        }),
        gw,
        process.env,
      );
    };
    await send("q1");
    expect((await admin`select paid_at from appointments where id = ${appt}`)[0].paid_at).toBeInstanceOf(Date);
    pushed.length = 0;
    status = "refunded";
    expect(await send("q2")).toEqual({ status: 200, result: "refunded" });
    expect(pushed[0].title).toBe("Pagamento de Ana estornado");
    expect((await admin`select paid_at, payment_method from appointments where id = ${appt}`)[0]).toEqual({
      paid_at: null,
      payment_method: null,
    });
  });

  it("mandar novo link com o WhatsApp fora: o link antigo continua abrindo", async () => {
    const { resendDepositLinkAction } = await import("@/features/payments/charge-actions");
    await booking.sendBookingMessage(T, appt, now);
    const old = tokenFrom(sent[0].text);
    wa.down = true;
    const r = await resendDepositLinkAction(appt);
    expect(r.ok).toBe(false);
    expect((await pp.loadPayView(old))?.state).toBe("open");
    wa.down = false;
    const r2 = await resendDepositLinkAction(appt);
    expect(r2.ok).toBe(true);
    expect(await pp.loadPayView(old)).toBeNull();
    expect((await pp.loadPayView(tokenFrom(sent.at(-1)!.text)))?.state).toBe("open");
  });
});
