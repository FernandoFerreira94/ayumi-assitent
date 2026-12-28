// @vitest-environment node
import { createHmac, randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MpApiError, type MpPayment, type PaymentGateway } from "@/features/payments/gateway";
import type { SaleDraft } from "@/features/sales/rules";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const now = new Date();
const later = (min: number) => new Date(now.getTime() + min * 60_000);
const acc = { mpUserId: "777" };
const secret = "whsec-teste";

const gwRef = vi.hoisted(() => ({ current: null as unknown }));
const session = vi.hoisted(() => ({ tenantId: "" }));
vi.mock("@/features/payments/mercadopago", () => ({ createMercadoPago: () => gwRef.current }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/tenant", () => {
  const who = async () => ({ tenantId: session.tenantId, userId: null, role: "owner" as const, professionalId: null });
  return { requireTenant: who, requireWritableTenant: who };
});

d("venda de produtos por QR do Mercado Pago", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, cli: string, svc: string, pomada: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let sales: typeof import("@/features/sales/core");
  let charge: typeof import("@/features/payments/sale-charge");
  let ch: typeof import("@/features/payments/charges");
  let wh: typeof import("@/features/payments/webhook");
  let sync: typeof import("@/features/payments/sync-run");
  let accounts: typeof import("@/features/payments/accounts");
  let actions: typeof import("@/features/sales/actions");

  const draft = (over: Partial<SaleDraft> = {}): SaleDraft => ({
    requestKey: randomUUID(),
    items: [{ productId: pomada, qty: 2 }],
    discountCents: 0,
    clientId: null,
    appointmentId: null,
    chargeService: false,
    method: "qr_mp",
    expectedTotalCents: 9000,
    ...over,
  });
  /** Venda aguardando, com a cobrança aberta. */
  const open = async (over: Partial<SaleDraft> = {}) => {
    const { saleId } = await withTenant(T, (tx) => sales.createSale(tx, { tenantId: T, userId: null }, draft(over), now));
    const { chargeId } = await withTenant(T, (tx) => charge.openSaleCharge(tx, saleId, now));
    return { saleId, chargeId };
  };
  const pay = (chargeId: string, over: Partial<MpPayment> = {}): MpPayment => ({
    id: "ORD9001",
    status: "approved",
    amountCents: 9000,
    currency: "BRL",
    externalReference: chargeId,
    collectorId: "777",
    method: "pix",
    ...over,
  });
  const apply = (p: MpPayment) => withTenant(T, (tx) => ch.applyProviderPayment(tx, p, acc, now));
  const stock = async () =>
    Number((await admin`select coalesce(sum(qty),0) as n from stock_moves where product_id = ${pomada}`)[0].n);
  const status = async (id: string) => (await admin`select status from product_sales where id = ${id}`)[0].status;
  const chargeRow = async (id: string) => (await admin`select * from payments_online where id = ${id}`)[0];
  const net = () =>
    withTenant(T, (tx) => sales.salesTotals(tx, [later(-1440), later(1440)])).then((t) => t.netCents);
  const appt = async () =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status)
      values (${T},${cli},${svc},6000,${now},${later(60)},'confirmed') returning id`
    )[0].id as string;
  const serviceOnly = (appointmentId: string) => ({
    items: [],
    appointmentId,
    chargeService: true,
    expectedTotalCents: 6000,
  });
  const paidOf = async (id: string) =>
    Number((await admin`select coalesce(sum(amount_cents),0) as n from client_ledger where appointment_id = ${id}`)[0].n);

  beforeAll(async () => {
    Object.assign(process.env, { MP_ENABLED: "true", MP_SALE_QR: "true", MP_WEBHOOK_SECRET: secret });
    ({ withTenant } = await import("@/db/client"));
    sales = await import("@/features/sales/core");
    charge = await import("@/features/payments/sale-charge");
    ch = await import("@/features/payments/charges");
    wh = await import("@/features/payments/webhook");
    sync = await import("@/features/payments/sync-run");
    accounts = await import("@/features/payments/accounts");
    actions = await import("@/features/sales/actions");
    admin = postgres(url!, { max: 1 });
  });
  afterAll(async () => admin.end());
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    await admin`truncate payment_events`;
    [{ id: T }] = await admin`insert into tenants (name, deposit_mode) values ('Studio','mercadopago') returning id`;
    [{ id: cli }] = await admin`insert into clients (tenant_id,name) values (${T},'Ana') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,6000) returning id`;
    [{ id: pomada }] =
      await admin`insert into products (tenant_id,name,price_cents) values (${T},'Pomada',4500) returning id`;
    await admin`insert into stock_moves (tenant_id,product_id,kind,qty) values (${T},${pomada},'purchase',20)`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,refresh_token,live_mode,expires_at)
      values (${T},'777','TEST-token','TG-r',false,${later(100 * 1440)})`;
    session.tenantId = T;
  });

  it("aprovado: baixa o estoque e paga a cobrança", async () => {
    const s = await open();
    expect(await apply(pay(s.chargeId))).toBe("sale_paid");
    expect(await stock()).toBe(18);
    expect((await chargeRow(s.chargeId)).status).toBe("paid");
  });

  it("mesmo pagamento em paralelo: uma baixa só", async () => {
    const s = await open();
    const got = await Promise.all([apply(pay(s.chargeId)), apply(pay(s.chargeId))]);
    expect(got.sort()).toEqual(["duplicate", "sale_paid"]);
    expect(await stock()).toBe(18);
  });

  it("webhook repetido não baixa de novo", async () => {
    const s = await open();
    const gw = { getPayment: vi.fn().mockResolvedValue(pay(s.chargeId)) } as unknown as PaymentGateway;
    const request = (rid: string) => {
      const ts = String(Math.floor(Date.now() / 1000));
      const v1 = createHmac("sha256", secret).update(`id:ord9001;request-id:${rid};ts:${ts};`).digest("hex");
      return new Request("https://app.test/api/payments/mercadopago?data.id=ORD9001&type=order", {
        method: "POST",
        headers: { "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": rid, "content-type": "application/json" },
        body: JSON.stringify({ type: "order", action: "order.processed", user_id: 777, data: { id: "ORD9001" } }),
      });
    };
    for (const rid of ["a", "a", "b"]) await wh.handleMpWebhook(request(rid), gw);
    expect(await stock()).toBe(18);
  });

  it("só serviço por QR: atendimento pago, estoque igual", async () => {
    const id = await appt();
    const s = await open(serviceOnly(id));
    expect(await apply(pay(s.chargeId, { amountCents: 6000 }))).toBe("sale_paid");
    expect(await paidOf(id)).toBe(6000);
    expect(await stock()).toBe(20);
  });

  it("valor 1 centavo menor: conferir, sem estoque", async () => {
    const s = await open();
    expect(await apply(pay(s.chargeId, { amountCents: 8999 }))).toBe("mismatch");
    expect(await status(s.saleId)).toBe("review");
    expect(await stock()).toBe(20);
  });

  it("cancelada e depois paga: conferir, sem extrato", async () => {
    const id = await appt();
    const s = await open(serviceOnly(id));
    await withTenant(T, (tx) => sales.cancelSale(tx, s.saleId, null, now));
    expect(await apply(pay(s.chargeId, { amountCents: 6000 }))).toBe("sale_review");
    expect(await paidOf(id)).toBe(0);
  });

  it("vencida pelo worker (consultando antes) e depois paga: conferir", async () => {
    const s = await open();
    await admin`update payments_online set mp_payment_id = 'ORD9001', created_at = ${later(-60)} where id = ${s.chargeId}`;
    const getPayment = vi.fn().mockResolvedValue(pay(s.chargeId, { status: "pending" }));
    await sync.runPaymentsSync({ getPayment } as unknown as PaymentGateway, later(31));
    expect(getPayment).toHaveBeenCalled();
    expect(await status(s.saleId)).toBe("expired");
    expect((await chargeRow(s.chargeId)).status).toBe("expired");
    expect(await apply(pay(s.chargeId))).toBe("sale_review");
  });

  it("segundo pagamento: avisa e não muda a venda", async () => {
    const s = await open();
    await apply(pay(s.chargeId));
    expect(await apply(pay(s.chargeId, { id: "ORD9002" }))).toBe("sale_double");
    expect(await apply(pay(s.chargeId, { id: "ORD9002", status: "refunded" }))).toBe("duplicate");
    expect(await status(s.saleId)).toBe("paid");
    expect(await stock()).toBe(18);
  });

  it("estorno: sai do Financeiro, anula o serviço e o estoque fica", async () => {
    const id = await appt();
    const s = await open({ appointmentId: id, chargeService: true, expectedTotalCents: 15000 });
    await apply(pay(s.chargeId, { amountCents: 15000 }));
    const refund = pay(s.chargeId, { amountCents: 15000, status: "refunded" });
    expect(await apply(refund)).toBe("sale_refunded");
    expect(await net()).toBe(0);
    expect(await paidOf(id)).toBe(0);
    expect(await stock()).toBe(18);
    expect(await apply(refund)).toBe("duplicate");
  });

  it("venda em conferência estornada: devolvida, estoque intacto", async () => {
    const s = await open();
    await apply(pay(s.chargeId, { amountCents: 100 }));
    expect(await apply(pay(s.chargeId, { amountCents: 100, status: "refunded" }))).toBe("sale_refunded");
    expect(await status(s.saleId)).toBe("refunded");
    expect(await stock()).toBe(20);
  });

  it("pago em dinheiro com o QR aberto: o do QR vira crédito", async () => {
    const id = await appt();
    const s = await open(serviceOnly(id));
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method) values (${T},${cli},${id},'payment',4000,'dinheiro')`;
    expect(await apply(pay(s.chargeId, { amountCents: 6000 }))).toBe("sale_paid");
    expect(await paidOf(id)).toBe(6000);
    const [credit] = await admin`select amount_cents from client_ledger where appointment_id is null`;
    expect(credit.amount_cents).toBe(4000);
  });

  it("falha de rede ao gerar: venda segue aguardando e a chave é a mesma", async () => {
    const s = await withTenant(T, (tx) => sales.createSale(tx, { tenantId: T, userId: null }, draft(), now));
    const createPix = vi.fn().mockRejectedValueOnce(new MpApiError(500));
    gwRef.current = { createPix };
    expect(await actions.startSaleQrAction(s.saleId)).toMatchObject({ ok: false, code: "SALE_QR_UNAVAILABLE" });
    expect(await status(s.saleId)).toBe("awaiting");
    const [c] = await admin`select id from payments_online`;
    createPix.mockResolvedValueOnce(pay(c.id, { status: "pending", pixQr: "000201-copia" }));
    const got = await actions.startSaleQrAction(s.saleId);
    expect(got.ok && got.data).toMatchObject({ state: "awaiting", copyPaste: "000201-copia", auto: true });
    expect(got.ok && got.data.svg).toContain("<svg");
    const [first, second] = createPix.mock.calls.map((call) => call[1]);
    expect(second).toEqual(first);
    expect(first.payerEmail).toBe(charge.SALE_PAYER_EMAIL);
    expect(first.description).toBe("Produtos · Studio");
  });

  it("cancelar QR já pago: aplica e devolve paid", async () => {
    const s = await open();
    await admin`update payments_online set mp_payment_id = 'ORD9001'`;
    const gw = {
      cancelOrder: vi.fn().mockRejectedValue(new MpApiError(409)),
      getPayment: vi.fn().mockResolvedValue(pay(s.chargeId)),
    } as unknown as PaymentGateway;
    expect(await charge.cancelSaleCharge(T, s.saleId, null, gw, now)).toBe("paid");
    expect(await stock()).toBe(18);
  });

  it("cancelar com o Mercado Pago fora: nada muda", async () => {
    const s = await open();
    await admin`update payments_online set mp_payment_id = 'ORD9001'`;
    const gw = {
      cancelOrder: vi.fn().mockRejectedValue(new MpApiError(500)),
      getPayment: vi.fn().mockRejectedValue(new MpApiError(500)),
    } as unknown as PaymentGateway;
    expect(await charge.cancelSaleCharge(T, s.saleId, null, gw, now)).toBe("unavailable");
    expect(await status(s.saleId)).toBe("awaiting");
  });

  it("cancelar QR aberto: cancela lá e aqui", async () => {
    const s = await open();
    await admin`update payments_online set mp_payment_id = 'ORD9001'`;
    const cancelOrder = vi.fn().mockResolvedValue(pay(s.chargeId, { status: "cancelled" }));
    expect(await charge.cancelSaleCharge(T, s.saleId, null, { cancelOrder } as unknown as PaymentGateway, now)).toBe(
      "cancelled",
    );
    expect(await status(s.saleId)).toBe("cancelled");
    expect((await chargeRow(s.chargeId)).status).toBe("cancelled");
  });

  it("voltar para o Pix próprio cancela a venda que esperava o Mercado Pago", async () => {
    const s = await open();
    await withTenant(T, (tx) => accounts.cancelOpenCharges(tx, T));
    expect(await status(s.saleId)).toBe("cancelled");
  });

  it("venda de outro estabelecimento: NOT_FOUND nas três actions", async () => {
    const s = await open();
    [{ id: session.tenantId }] = await admin`insert into tenants (name) values ('Outro') returning id`;
    for (const action of [actions.startSaleQrAction, actions.saleStatusAction, actions.cancelSaleQrAction])
      expect(await action(s.saleId)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });
});
