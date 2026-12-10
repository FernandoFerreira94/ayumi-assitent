// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MpPayment, PaymentGateway } from "@/features/payments/gateway";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const now = new Date("2030-04-01T12:00:00Z");

d("página do sinal (/p/<token>)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, cli: string, svc: string, appt: string, token: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let ch: typeof import("@/features/payments/charges");
  let pp: typeof import("@/features/payments/pay-page");

  const order = (chargeId: string, over: Partial<MpPayment> = {}): MpPayment => ({
    id: "ORD1",
    status: "pending",
    amountCents: 3000,
    currency: "BRL",
    externalReference: chargeId,
    method: "pix",
    pixQr: "00020126…",
    pixQrBase64: "iVBOR",
    ...over,
  });
  const gw = (p: Partial<MpPayment> = {}, chargeId = () => "") =>
    ({
      createPix: vi.fn(async () => order(chargeId(), p)),
      createCard: vi.fn(async () => order(chargeId(), { method: "cartao", pixQr: undefined, ...p })),
    }) as unknown as PaymentGateway;
  const chargeId = async () => (await admin`select id from payments_online where appointment_id = ${appt}`)[0].id;

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    ({ withTenant } = await import("@/db/client"));
    ch = await import("@/features/payments/charges");
    pp = await import("@/features/payments/pay-page");
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode, address_city) values ('Studio Yumi','mercadopago','São José dos Campos') returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977770002') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Esmaltação',60,8000) returning id`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,refresh_token,public_key,live_mode,expires_at)
      values (${T},'777','TEST-token','TG-r','TEST-pk',false,${new Date(now.getTime() + 100 * 86_400_000)})`;
    [{ id: appt }] =
      await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status,deposit_requested_cents)
      values (${T},${cli},${svc},8000,'2030-04-10 17:00Z','2030-04-10 18:00Z','pending_confirmation',3000) returning id`;
    token = (await withTenant(T, (tx) => ch.openCharge(tx, appt, now)))!.linkToken;
  });
  afterAll(async () => {
    delete process.env.MP_ENABLED;
    await admin.end();
  });

  it("mostra o horário, o sinal, o que falta no dia e a chave pública do cartão", async () => {
    const v = await pp.loadPayView(token, now);
    expect(v).toMatchObject({
      state: "open",
      salon: "Studio Yumi",
      client: "Ana",
      service: "Esmaltação",
      amountCents: 3000,
      restCents: 5000,
      acceptCard: true,
      publicKey: "TEST-pk",
      hasEmail: false,
      pix: null,
    });
    expect(await pp.loadPayView("x".repeat(32), now)).toBeNull();
    expect(await pp.loadPayView("../../etc", now)).toBeNull();
  });

  it("pedido igual ao que a cliente deve (preço menos a sessão do pacote) é pagamento total", async () => {
    expect((await pp.loadPayView(token, now))?.full).toBe(false);
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,sessions)
      values (${T},${cli},${appt},'session_reserve',3000,1)`;
    await admin`update appointments set deposit_requested_cents = 5000 where id = ${appt}`;
    expect((await pp.loadPayView(token, now))?.full).toBe(true);
  });

  it("Pix: sem e-mail pede; com e-mail gera uma vez e devolve o mesmo depois", async () => {
    expect(await pp.payByLink(token, { method: "pix" }, gw(), now)).toEqual({ ok: false, code: "EMAIL" });
    const id = await chargeId();
    const g = gw({}, () => id);
    const r = await pp.payByLink(token, { method: "pix", email: "ana@exemplo.com" }, g, now);
    expect(r).toEqual({ ok: true, state: "open", pix: { qr: "00020126…", qrBase64: "iVBOR" } });
    expect(await pp.payByLink(token, { method: "pix" }, g, now)).toEqual(r);
    expect(g.createPix).toHaveBeenCalledTimes(1);
    expect((await pp.loadPayView(token, now))?.pix).toEqual({ qr: "00020126…", qrBase64: "iVBOR" });
  });

  it("cartão aprovado confirma na hora; recusado avisa sem fechar o link", async () => {
    const id = await chargeId();
    const card = {
      method: "cartao" as const,
      cardToken: "tok_123456789",
      paymentMethodId: "visa",
      paymentType: "credit_card" as const,
      email: "ana@exemplo.com",
    };
    expect(
      await pp.payByLink(
        token,
        card,
        gw({ status: "rejected" }, () => id),
        now,
      ),
    ).toEqual({
      ok: false,
      code: "CARD_REJECTED",
      reason: "generic",
    });
    expect((await pp.loadPayView(token, now))?.state).toBe("open");
    expect(
      await pp.payByLink(
        token,
        card,
        gw({ status: "approved" }, () => id),
        now,
      ),
    ).toEqual({ ok: true, state: "paid" });
    expect((await pp.loadPayView(token, now))?.state).toBe("paid");
    // Sinal entrou no extrato; a confirmação e o recibo saem pelo aviso agendado (mesmo caminho do sinal manual)
    expect((await admin`select count(*)::int n from client_ledger where appointment_id = ${appt}`)[0].n).toBe(1);
    expect(
      (await admin`select deposit_notice_at from appointments where id = ${appt}`)[0].deposit_notice_at,
    ).not.toBeNull();
  });

  it("venceu, desconectou ou o horário foi cancelado: link não cobra", async () => {
    expect((await pp.loadPayView(token, new Date("2030-04-03T12:00:00Z")))?.state).toBe("expired");
    await admin`update payment_accounts set status = 'revoked'`;
    expect((await pp.loadPayView(token, now))?.state).toBe("closed");
    await admin`update payment_accounts set status = 'active'`;
    await admin`update appointments set status = 'cancelled' where id = ${appt}`;
    expect((await pp.loadPayView(token, now))?.state).toBe("closed");
  });

  it("corpo do POST: só o formato esperado passa", () => {
    expect(pp.parsePayRequest({ method: "pix" })).toEqual({ method: "pix" });
    expect(pp.parsePayRequest({ method: "cartao", cardToken: "abc" })).toBeNull();
    expect(
      pp.parsePayRequest({
        method: "cartao",
        cardToken: "tok_123456789",
        paymentMethodId: "visa",
        email: "a@b.co",
        amount: 1,
      }),
    ).toEqual({
      method: "cartao",
      cardToken: "tok_123456789",
      paymentMethodId: "visa",
      paymentType: "credit_card",
      email: "a@b.co",
    });
    expect(pp.parsePayRequest("x")).toBeNull();
  });
  it("Pix pago sem aviso: a página pergunta ao Mercado Pago e confirma (no máximo a cada 15 s)", async () => {
    const g = gw({}, () => "");
    const id = await chargeId();
    (g.createPix as ReturnType<typeof vi.fn>).mockImplementation(async () => order(id));
    await pp.payByLink(token, { method: "pix", email: "ana@exemplo.com" }, g, now);
    const getPayment = vi.fn(async () => order(id, { status: "pending" }));
    const g2 = { ...g, getPayment } as unknown as PaymentGateway;
    expect(await pp.payStatus(token, g2, now)).toBe("open");
    expect(getPayment).toHaveBeenCalledTimes(1);
    getPayment.mockImplementation(async () => order(id, { status: "approved" }));
    // Dentro dos 15 s não pergunta de novo
    expect(await pp.payStatus(token, g2, new Date(now.getTime() + 5_000))).toBe("open");
    expect(getPayment).toHaveBeenCalledTimes(1);
    expect(await pp.payStatus(token, g2, new Date(now.getTime() + 16_000))).toBe("paid");
    expect(getPayment).toHaveBeenCalledWith("TEST-token", "ORD1");
    const [l] = await admin`select amount_cents from client_ledger where external_id = 'mp:ORD1'`;
    expect(l.amount_cents).toBe(3000);
  });
  it("cartão recusado depois do Pix: o QR do Pix e a order dele continuam valendo", async () => {
    const id = await chargeId();
    await pp.payByLink(
      token,
      { method: "pix", email: "ana@exemplo.com" },
      gw({}, () => id),
      now,
    );
    const card = {
      method: "cartao" as const,
      cardToken: "tok_123456789",
      paymentMethodId: "visa",
      paymentType: "credit_card" as const,
      email: "ana@exemplo.com",
    };
    const r = await pp.payByLink(
      token,
      card,
      gw({ id: "ORD2", status: "rejected" }, () => id),
      now,
    );
    expect(r).toMatchObject({ ok: false, code: "CARD_REJECTED" });
    const [c] = await admin`select mp_payment_id, pix_qr, method from payments_online where id = ${id}`;
    expect(c).toMatchObject({ mp_payment_id: "ORD1", pix_qr: "00020126…", method: "pix" });
    expect((await pp.loadPayView(token, now))?.pix?.qr).toBe("00020126…");
  });

  it("cartão em análise que o banco recusa: a página para de esperar e mostra o motivo", async () => {
    const id = await chargeId();
    const card = {
      method: "cartao" as const,
      cardToken: "tok_123456789",
      paymentMethodId: "visa",
      paymentType: "credit_card" as const,
      email: "ana@exemplo.com",
    };
    const g = gw({ id: "ORD3", status: "in_process" }, () => id);
    expect(await pp.payByLink(token, card, g, now)).toEqual({ ok: true, state: "open", review: true });
    const getPayment = vi.fn(async () =>
      order(id, { id: "ORD3", method: "cartao", status: "rejected", statusDetail: "cc_rejected_insufficient_amount" }),
    );
    const g2 = { ...g, getPayment } as unknown as PaymentGateway;
    expect(await pp.payStatusDetail(token, g2, new Date(now.getTime() + 60_000))).toEqual({
      state: "open",
      rejected: "funds",
    });
    // A cobrança volta a aceitar outro pagamento (não fica presa na order recusada)
    expect((await admin`select mp_payment_id from payments_online where id = ${id}`)[0].mp_payment_id).toBeNull();
  });

  describe("cobrança de pacote (link enviado pelo WhatsApp)", () => {
    let pkgId: string, pkgToken: string, pkgChargeId: string;
    beforeEach(async () => {
      [{ id: pkgId }] = await admin`insert into client_packages
        (tenant_id, client_id, name, service_id, service_ids, sessions_total, price_cents, sold_on, awaiting_cents)
        values (${T}, ${cli}, 'Pacote Limpeza', ${svc}, ${[svc]}::uuid[], 5, 22500, '2030-04-01', 22500) returning id`;
      const pl = await import("@/features/payments/package-link");
      const c = (await withTenant(T, (tx) => pl.openPackageCharge(tx, pkgId, now)))!;
      pkgToken = c.linkToken;
      pkgChargeId = c.id;
    });

    it("a página abre com o nome do pacote, as sessões e o valor (sem horário)", async () => {
      const v = await pp.loadPayView(pkgToken, now);
      expect(v).toMatchObject({
        state: "open",
        kind: "package",
        pkg: { name: "Pacote Limpeza", sessions: 5 },
        salon: "Studio Yumi",
        client: "Ana",
        amountCents: 22500,
        restCents: 0,
        calendarUrl: null,
      });
    });

    it("pacote cancelado fecha o link; link vencido aparece como vencido", async () => {
      expect((await pp.loadPayView(pkgToken, new Date(now.getTime() + 49 * 3_600_000)))?.state).toBe("expired");
      await admin`update client_packages set cancelled_at = ${now} where id = ${pkgId}`;
      expect((await pp.loadPayView(pkgToken, now))?.state).toBe("closed");
    });

    it("Pix do pacote vai ao Mercado Pago com a descrição 'Pacote · nome'", async () => {
      const g = gw({ amountCents: 22500 }, () => pkgChargeId);
      expect(await pp.payByLink(pkgToken, { method: "pix", email: "ana@exemplo.com" }, g, now)).toMatchObject({
        ok: true,
        state: "open",
      });
      expect((g.createPix as ReturnType<typeof vi.fn>).mock.calls[0]![1]).toMatchObject({
        description: "Pacote · Pacote Limpeza",
        amountCents: 22500,
      });
    });

    it("payStatusDetail: Pix tardio aprovado vira 'paid' e libera as sessões", async () => {
      const g = gw({ amountCents: 22500 }, () => pkgChargeId);
      await pp.payByLink(pkgToken, { method: "pix", email: "ana@exemplo.com" }, g, now);
      const getPayment = vi.fn(async () =>
        order(pkgChargeId, { id: "ORD1", status: "approved", amountCents: 22500, collectorId: "777" }),
      );
      const g2 = { ...g, getPayment } as unknown as PaymentGateway;
      expect(await pp.payStatusDetail(pkgToken, g2, new Date(now.getTime() + 60_000))).toEqual({ state: "paid" });
      expect((await admin`select awaiting_cents from client_packages where id = ${pkgId}`)[0].awaiting_cents).toBeNull();
      expect((await pp.loadPayView(pkgToken, now))).toMatchObject({ state: "paid", receipt: { ref: "ORD1" } });
    });
  });
});
