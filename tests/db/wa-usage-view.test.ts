// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2026-12-20T12:00:00Z");
const OWNER = { paysPlan: true, native: false };

d("loadUsageView: o que a tela mostra do saldo de mensagens (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let view: typeof import("@/features/whatsapp/usage-view");
  const billing = process.env.BILLING_ENABLED;

  beforeAll(async () => {
    assertTestDatabase();
    process.env.BILLING_ENABLED = "true";
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    view = await import("@/features/whatsapp/usage-view");
  });
  afterAll(async () => {
    process.env.BILLING_ENABLED = billing;
    await admin.end();
  });

  // Cada caso tem o próprio salão: a leitura é por salão, então o que já existe no banco não interfere
  const salon = async (provider = "gupshup", status = "active") => {
    const [{ id }] = await admin`insert into tenants (name, plan, whatsapp_provider)
      values ('Studio Lia', 'empresa', ${provider}) returning id`;
    await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
      values (${id}, 'empresa_2_3', 'month', ${status}, 9990)`;
    return id as string;
  };
  const used = (tenantId: string, units: number) =>
    admin`insert into wa_usage (tenant_id, kind, units, franchise, status, created_at)
      values (${tenantId}, 'notice', ${units}, 1200, 'sent', ${NOW})`;

  it.each(["evolution", "meta"])("salão %s não tem saldo da Bubbly", async (provider) => {
    expect(await view.loadUsageView(await salon(provider), OWNER, NOW)).toBeNull();
  });

  it("dona com a cobrança ligada: uso, mês e pode comprar", async () => {
    const t = await salon();
    await used(t, 960);
    expect(await view.loadUsageView(t, OWNER, NOW)).toEqual({
      level: "warn",
      used: 960,
      limit: 1200,
      packLimit: 0,
      packCount: 0,
      packLastDay: null,
      month: "2026-12",
      paused: null,
      canBuy: true,
      newPackLastDay: "2027-01-31",
    });
  });

  it("pacote pago entra no limite e informa o último dia em que vale", async () => {
    const t = await salon();
    await admin`insert into billing_message_packs (tenant_id, pack_id, messages, amount_cents, status, paid_at, valid_until)
      values (${t}, 'msgs_500', 500, 4490, 'approved', '2026-12-10T12:00:00Z', '2027-02-01T03:00:00Z')`;
    expect(await view.loadUsageView(t, OWNER, NOW)).toMatchObject({
      limit: 1700,
      packLimit: 500,
      packCount: 1,
      packLastDay: "2027-01-31",
    });
  });

  it("gerente e app da loja: sem compra", async () => {
    const t = await salon();
    expect((await view.loadUsageView(t, { paysPlan: false, native: false }, NOW))?.canBuy).toBe(false);
    expect((await view.loadUsageView(t, { paysPlan: true, native: true }, NOW))?.canBuy).toBe(false);
  });

  it("pagamento atrasado: pausado e sem compra", async () => {
    const t = await salon("gupshup", "past_due");
    expect(await view.loadUsageView(t, OWNER, NOW)).toMatchObject({ paused: "past_due", canBuy: false });
  });

  it("cobrança desligada: sem compra", async () => {
    const t = await salon();
    process.env.BILLING_ENABLED = "false";
    try {
      expect((await view.loadUsageView(t, OWNER, NOW))?.canBuy).toBe(false);
    } finally {
      process.env.BILLING_ENABLED = "true";
    }
  });

  it.each(["read_only_since", "closed_at"])("conta com %s: nada a mostrar", async (column) => {
    const t = await salon();
    await admin`update tenants set ${admin(column)} = now() where id = ${t}`;
    expect(await view.loadUsageView(t, OWNER, NOW)).toBeNull();
  });
});
