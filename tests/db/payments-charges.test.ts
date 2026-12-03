// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MpPayment, PaymentGateway } from "@/features/payments/gateway";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const now = new Date("2030-04-01T12:00:00Z");
const acc = { mpUserId: "777" };

d("cobrança do sinal pelo Mercado Pago", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, cli: string, svc: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let ch: typeof import("@/features/payments/charges");

  const appt = async (startsAt = "2030-04-10 13:00Z", requested: number | null = 3000) =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status,deposit_requested_cents)
      values (${T},${cli},${svc},8000,${startsAt},${startsAt}::timestamptz + interval '1 hour','pending_confirmation',${requested}) returning id`
    )[0].id as string;
  const pay = (chargeId: string, over: Partial<MpPayment> = {}): MpPayment => ({
    id: String(Math.floor(Math.random() * 1e9)),
    status: "approved",
    amountCents: 3000,
    currency: "BRL",
    externalReference: chargeId,
    collectorId: "777",
    method: "pix",
    ...over,
  });
  const ledger = (id: string) =>
    admin`select amount_cents, appointment_id, external_id from client_ledger where client_id = ${cli} and (appointment_id = ${id} or appointment_id is null) order by created_at`;
  const open = (id: string) => withTenant(T, (tx) => ch.openCharge(tx, id, now));

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ch = await import("@/features/payments/charges");
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode) values ('Studio Yumi','mercadopago') returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana','+5511977770002') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Unha',60,8000) returning id`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,refresh_token,live_mode,expires_at)
      values (${T},'777','TEST-token','TG-r',false,${new Date(now.getTime() + 100 * 86_400_000)})`;
  });
  afterAll(async () => admin.end());

  it("abrir de novo reaproveita a cobrança e troca o token do link", async () => {
    const id = await appt();
    const a = await open(id);
    const b = await open(id);
    expect(a && b && a.id === b.id).toBe(true);
    expect(a!.amountCents).toBe(3000);
    expect(a!.expiresAt.toISOString()).toBe("2030-04-02T12:00:00.000Z");
    expect(await withTenant(T, (tx) => ch.chargeByToken(tx, a!.linkToken))).toBeNull();
    expect((await withTenant(T, (tx) => ch.chargeByToken(tx, b!.linkToken)))?.id).toBe(b!.id);
  });

  it("modo Pix próprio, sem sinal ou horário em 1 h: não abre", async () => {
    expect(await open(await appt("2030-04-01 13:00Z"))).toBeNull();
    expect(await open(await appt("2030-04-12 13:00Z", null))).toBeNull();
    await admin`update tenants set deposit_mode = 'pix_key'`;
    expect(await open(await appt("2030-04-13 13:00Z"))).toBeNull();
  });

  it("aprovado duas vezes: um lançamento só e o recibo agendado", async () => {
    const id = await appt();
    const c = (await open(id))!;
    const p = pay(c.id);
    expect(await withTenant(T, (tx) => ch.applyProviderPayment(tx, p, acc, now))).toBe("confirmed");
    expect(await withTenant(T, (tx) => ch.applyProviderPayment(tx, p, acc, now))).toBe("duplicate");
    const rows = await ledger(id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ amount_cents: 3000, appointment_id: id, external_id: `mp:${p.id}` });
    const [a] = await admin`select deposit_notice_at from appointments where id = ${id}`;
    expect(a.deposit_notice_at).toBeInstanceOf(Date);
    expect((await admin`select status from payments_online where id = ${c.id}`)[0].status).toBe("paid");
  });

  it("valor diferente não confirma nem lança", async () => {
    const id = await appt();
    const c = (await open(id))!;
    expect(await withTenant(T, (tx) => ch.applyProviderPayment(tx, pay(c.id, { amountCents: 2500 }), acc, now))).toBe(
      "mismatch",
    );
    expect(await ledger(id)).toHaveLength(0);
  });

  it("pagamento de outra conta é ignorado", async () => {
    const id = await appt();
    const c = (await open(id))!;
    expect(await withTenant(T, (tx) => ch.applyProviderPayment(tx, pay(c.id, { collectorId: "888" }), acc, now))).toBe(
      "ignored",
    );
    expect(await ledger(id)).toHaveLength(0);
  });

  it("sinal já marcado à mão: o pagamento do Mercado Pago vira crédito, sem confirmar de novo", async () => {
    const id = await appt();
    const c = (await open(id))!;
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method) values (${T},${cli},${id},'payment',3000,'pix')`;
    expect(await withTenant(T, (tx) => ch.applyProviderPayment(tx, pay(c.id), acc, now))).toBe("late_credit");
    const rows = await ledger(id);
    expect(rows.filter((r) => r.appointment_id === null)).toHaveLength(1);
  });

  it("estorno no Mercado Pago anula o lançamento uma vez", async () => {
    const id = await appt();
    const c = (await open(id))!;
    const p = pay(c.id);
    await withTenant(T, (tx) => ch.applyProviderPayment(tx, p, acc, now));
    expect(await withTenant(T, (tx) => ch.applyProviderPayment(tx, { ...p, status: "refunded" }, acc, now))).toBe(
      "refunded",
    );
    expect(await withTenant(T, (tx) => ch.applyProviderPayment(tx, { ...p, status: "refunded" }, acc, now))).toBe(
      "duplicate",
    );
    const sum = (await ledger(id)).reduce((t, r) => t + r.amount_cents, 0);
    expect(sum).toBe(0);
  });

  it("Pix guarda o copia e cola; cartão aprovado já confirma", async () => {
    const id = await appt();
    const c = (await open(id))!;
    const gw = {
      createPix: vi
        .fn()
        .mockResolvedValue(pay(c.id, { id: "5001", status: "pending", pixQr: "000201", pixQrBase64: "iVB" })),
      createCard: vi.fn().mockResolvedValue(pay(c.id, { id: "5002", method: "cartao" })),
    } as unknown as PaymentGateway;
    const r1 = await withTenant(T, (tx) => ch.payCharge(tx, gw, c.id, { method: "pix", payerEmail: "ana@x.com" }, now));
    expect(r1).toMatchObject({ ok: true, applied: "pending" });
    expect((gw.createPix as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe("TEST-token");
    expect((gw.createPix as ReturnType<typeof vi.fn>).mock.calls[0][1]).toMatchObject({
      amountCents: 3000,
      description: "Sinal · Studio Yumi",
    });
    expect((await admin`select pix_qr from payments_online where id = ${c.id}`)[0].pix_qr).toBe("000201");
    const r2 = await withTenant(T, (tx) =>
      ch.payCharge(
        tx,
        gw,
        c.id,
        { method: "cartao", cardToken: "tok", paymentMethodId: "visa", payerEmail: "ana@x.com" },
        now,
      ),
    );
    expect(r2).toMatchObject({ ok: true, applied: "confirmed" });
  });
});
