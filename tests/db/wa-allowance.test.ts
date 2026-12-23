// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const ON = { BILLING_ENABLED: "true" };
const DAY = 24 * 3_600_000;

d("loadAllowance: os fatos do salão vindos do banco (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let loadAllowance: typeof import("@/features/billing/wa-allowance").loadAllowance;
  const now = new Date();

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    ({ loadAllowance } = await import("@/features/billing/wa-allowance"));
    await admin`truncate tenants cascade`;
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  // Cada caso tem o próprio salão: não precisa limpar o banco entre eles
  const salon = async (billingTest = false) => {
    const [{ id }] = await admin`insert into tenants (name, plan, billing_test)
      values ('Studio Lia', 'empresa', ${billingTest}) returning id`;
    return id as string;
  };
  const sub = (tenantId: string, planId: string, status: string, periodEnd: Date | null = null) =>
    admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, current_period_end)
      values (${tenantId}, ${planId}, 'month', ${status}, 9990, ${periodEnd})`;
  const professionals = (tenantId: string, count: number, active: boolean) =>
    admin`insert into professionals (tenant_id, display_name, active)
      select ${tenantId}::uuid, 'Pro ' || n, ${active} from generate_series(1, ${count}::int) n`;

  it("conta em teste com checkout aberto (assinatura pending) continua no teste", async () => {
    const t = await salon();
    await sub(t, "empresa_7_10", "pending");
    expect(await loadAllowance(t, now, ON)).toEqual({ ok: true, franchise: 1200 });
  });

  it("conta de teste com pagamento atrasado fica parada mesmo com a chave global desligada", async () => {
    const t = await salon(true);
    await sub(t, "empresa_2_3", "past_due");
    expect(await loadAllowance(t, now, {})).toEqual({ ok: false, reason: "past_due" });
  });

  it("cancelada dentro do período pago mantém a faixa", async () => {
    const t = await salon();
    await sub(t, "empresa_4_6", "canceled", new Date(now.getTime() + 3 * DAY));
    expect(await loadAllowance(t, now, ON)).toEqual({ ok: true, franchise: 2400 });
  });

  it("só profissionais ativas contam para a faixa", async () => {
    const t = await salon();
    await professionals(t, 3, true);
    await professionals(t, 4, false);
    expect(await loadAllowance(t, now, {})).toEqual({ ok: true, franchise: 1200 });
    await professionals(t, 1, true);
    expect(await loadAllowance(t, now, {})).toEqual({ ok: true, franchise: 2400 });
  });
});
