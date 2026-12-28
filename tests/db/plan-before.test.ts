// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2026-12-28T12:00:00Z");
const NEXT = new Date("2027-01-28T12:00:00Z");

const state = vi.hoisted(() => ({ tenantId: "", role: "owner" }));
vi.mock("@/lib/tenant", () => ({
  requireTenant: async () => ({ tenantId: state.tenantId, role: state.role, professionalId: null }),
}));

d("plano de antes da troca (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let T: string;
  const before = async () => (await db`select plan_before from tenants where id = ${T}`)[0]!.plan_before;

  let core: typeof import("@/features/admin/account-plan-core");
  let apply: typeof import("@/features/billing/apply");
  let dismiss: (shown: string) => Promise<unknown>;
  let orm: ReturnType<typeof import("@/db/client").getDb>;

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    core = await import("@/features/admin/account-plan-core");
    apply = await import("@/features/billing/apply");
    dismiss = (await import("@/features/billing/plan-notice-actions")).dismissPlanNoticeAction;
    orm = (await import("@/db/client")).getDb();
  });
  beforeEach(async () => {
    await db`delete from tenants where name = 'Plano Antes'`;
    [{ id: T }] = await db`insert into tenants (name) values ('Plano Antes') returning id`;
    state.tenantId = T;
    state.role = "owner";
  });
  afterAll(async () => {
    await db`delete from tenants where name = 'Plano Antes'`;
    await db.end();
  });

  it("troca do admin guarda o plano de antes da primeira troca não vista", async () => {
    expect(await before()).toBeNull();
    await core.setAccountPlan(orm, T, "empresa");
    await core.setAccountPlan(orm, T, "individual");
    expect(await before()).toBe("gratis:individual");
  });

  it("Entendi limpa; com o plano já trocado de novo, não apaga o aviso novo", async () => {
    await core.setAccountPlan(orm, T, "empresa");
    expect(await dismiss("gratis:individual")).toEqual({ ok: true, data: null });
    expect(await before()).toBe("gratis:individual");
    expect(await dismiss("gratis:empresa")).toEqual({ ok: true, data: null });
    expect(await before()).toBeNull();
  });

  it("gerente não consome o aviso da responsável", async () => {
    await core.setAccountPlan(orm, T, "empresa");
    state.role = "admin";
    expect(await dismiss("gratis:empresa")).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await before()).toBe("gratis:individual");
  });

  it("ativação paga guarda o plano grátis, e o aviso repetido do Mercado Pago não traz de volta", async () => {
    const [{ id }] = await db`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id)
      values (${T}, 'individual', 'month', 'pending', 3990, ${"pre-" + T}) returning id`;
    const mp = {
      id: "pre-" + T,
      status: "authorized" as const,
      externalReference: id as string,
      amountCents: 3990,
      currency: "BRL",
      interval: "month" as const,
      nextPaymentAt: NEXT,
    };
    await apply.applyPreapproval(orm, mp, NOW);
    expect(await before()).toBe("gratis:individual");
    expect(await dismiss("individual")).toMatchObject({ ok: true });
    await apply.applyPreapproval(orm, mp, NOW);
    expect(await before()).toBeNull();
  });

  it("descida agendada efetivada guarda a faixa antiga", async () => {
    await db`update tenants set plan = 'empresa' where id = ${T}`;
    const change = { planId: "empresa_2_3" as const, interval: "month" as const, autoAgenda: false, amountCents: 12990, requestedAt: NOW.toISOString() };
    const [{ id }] = await db`insert into billing_subscriptions
      (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id, pending_change)
      values (${T}, 'empresa_4_6', 'month', 'active', 21990, ${"pre-" + T}, ${db.json(change)}) returning id`;
    const gw = { updatePreapprovalAmount: async () => {} };
    await apply.settlePendingChange(orm, gw as never, { subscriptionId: id, mpPreapprovalId: "pre-" + T, change }, NOW);
    expect(await before()).toBe("empresa_4_6");
  });
});
