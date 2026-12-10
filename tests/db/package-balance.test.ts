// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { MpPayment } from "@/features/payments/gateway";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const acc = { mpUserId: "777" };
const now = new Date("2031-03-10T15:00:00Z");

d("cobrança e pagamento do restante do pacote (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, C: string, S: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let ch: typeof import("@/features/payments/charges");
  let pl: typeof import("@/features/payments/package-link");
  let wp: typeof import("@/features/wallet/packages");

  /** Pacote ativo (sinal pago) com restante de R$ 105,00 */
  const pkg = async (over: { awaiting?: number | null; balance?: number | null; cancelled?: boolean } = {}) => {
    const awaiting = over.awaiting === undefined ? null : over.awaiting;
    const balance = over.balance === undefined ? 10500 : over.balance;
    const [p] = await admin`insert into client_packages
      (tenant_id, client_id, name, service_id, service_ids, sessions_total, price_cents, sold_on, expires_on, awaiting_cents,
       balance_cents, balance_link_at, cancelled_at)
      values (${T}, ${C}, '5 Escovas', ${S}, ${[S]}::uuid[], 5, 22500, '2031-03-05', '2031-04-04', ${awaiting},
        ${balance}, ${balance === null ? null : now}, ${over.cancelled ? now : null}) returning id`;
    return p.id as string;
  };
  const open = async (id: string) => withTenant(T, (tx) => pl.openPackageBalanceCharge(tx, id, now));
  const pay = (chargeId: string, over: Partial<MpPayment> = {}): MpPayment => ({
    id: String(Math.floor(Math.random() * 1e9)),
    status: "approved",
    amountCents: 10500,
    currency: "BRL",
    externalReference: chargeId,
    collectorId: "777",
    method: "pix",
    ...over,
  });
  const apply = (p: MpPayment) => withTenant(T, (tx) => ch.applyProviderPayment(tx, p, acc, now));
  const ledger = (id: string) =>
    admin`select kind, amount_cents, method, reason, external_id from client_ledger where client_package_id = ${id} order by kind, external_id`;
  const row = async (id: string) =>
    (await admin`select balance_cents, balance_link_at from client_packages where id = ${id}`)[0];
  const status = async (id: string) => (await admin`select status from payments_online where id = ${id}`)[0].status;

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    ({ withTenant } = await import("@/db/client"));
    ch = await import("@/features/payments/charges");
    pl = await import("@/features/payments/package-link");
    wp = await import("@/features/wallet/packages");
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    await admin`delete from tenants`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode) values ('Studio Restante','mercadopago') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Escova',60,5000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977771111') returning id`;
  });
  afterAll(async () => {
    delete process.env.MP_ENABLED;
    await admin.end();
  });

  it("abre a cobrança do restante: valor, kind e 48 h", async () => {
    const id = await pkg();
    const c = (await open(id))!;
    expect(c.amountCents).toBe(10500);
    expect(c.expiresAt.getTime()).toBe(now.getTime() + 48 * 3_600_000);
    const [r] = await admin`select kind, status, amount_cents, appointment_id from payments_online where id = ${c.id}`;
    expect(r).toMatchObject({ kind: "package_balance", status: "open", amount_cents: 10500, appointment_id: null });
  });

  it("reaproveita a cobrança aberta trocando o token", async () => {
    const id = await pkg();
    const a = (await open(id))!;
    const b = (await open(id))!;
    expect(b.id).toBe(a.id);
    expect(b.linkToken).not.toBe(a.linkToken);
  });

  it("pacote ainda pendente do sinal, cancelado, sem restante ou fora do MP: null", async () => {
    expect(await open(await pkg({ awaiting: 12000 }))).toBeNull();
    expect(await open(await pkg({ cancelled: true }))).toBeNull();
    expect(await open(await pkg({ balance: null }))).toBeNull();
    await admin`update tenants set deposit_mode = 'pix_key' where id = ${T}`;
    expect(await open(await pkg())).toBeNull();
  });

  it("pago: quita o restante, 1 payment no extrato, cobrança paga; repetido é duplicate", async () => {
    const id = await pkg();
    const c = (await open(id))!;
    const p = pay(c.id);
    expect(await apply(p)).toBe("package_paid");
    expect(await row(id)).toMatchObject({ balance_cents: null, balance_link_at: null });
    const l = await ledger(id);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({
      kind: "payment",
      amount_cents: 10500,
      method: "pix",
      reason: "Restante do pacote 5 Escovas",
      external_id: `mp:${p.id}`,
    });
    expect(await status(c.id)).toBe("paid");
    expect(await apply(p)).toBe("duplicate");
    expect(await ledger(id)).toHaveLength(1);
  });

  it("outro pagamento depois de quitado vira crédito", async () => {
    const id = await pkg();
    const c = (await open(id))!;
    expect(await apply(pay(c.id))).toBe("package_paid");
    expect(await apply(pay(c.id))).toBe("package_credit");
    const l = await ledger(id);
    expect(l.map((r) => r.kind).sort()).toEqual(["credit_in", "payment", "payment"]);
  });

  it("pacote cancelado com cobrança paga vira crédito", async () => {
    const id = await pkg();
    const c = (await open(id))!;
    await admin`update client_packages set cancelled_at = ${now} where id = ${id}`;
    expect(await apply(pay(c.id))).toBe("package_credit");
    expect((await ledger(id)).map((r) => r.kind).sort()).toEqual(["credit_in", "payment"]);
  });

  it("receivePackageBalance: payment manual, zera o restante e cancela a cobrança aberta", async () => {
    const id = await pkg();
    const c = (await open(id))!;
    const r = await withTenant(T, (tx) => wp.receivePackageBalance(tx, { clientPackageId: id, method: "dinheiro", createdBy: null }));
    expect(r).toBe("received");
    expect(await row(id)).toMatchObject({ balance_cents: null, balance_link_at: null });
    const l = await ledger(id);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ kind: "payment", amount_cents: 10500, method: "dinheiro" });
    expect(await status(c.id)).toBe("cancelled");
    expect(await withTenant(T, (tx) => wp.receivePackageBalance(tx, { clientPackageId: id, method: "dinheiro", createdBy: null }))).toBe("nothing_due");
  });
});
