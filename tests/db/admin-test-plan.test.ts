// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

// Sessão e rotas simuladas; guard, registro, regra e banco são de verdade.
const state = vi.hoisted(() => ({
  session: null as null | { user: { id: string; twoFactorEnabled?: boolean }; session: { id: string } },
}));
vi.mock("@/lib/session", () => ({
  requireSession: async () => {
    if (!state.session) throw new Error("REDIRECT:/login");
    return state.session;
  },
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const owner = vi.hoisted(() => ({ tenantId: "" }));
vi.mock("@/lib/tenant", () => {
  const t = async () => ({ tenantId: owner.tenantId, userEmail: "dona@t.test", role: "owner" as const, professionalId: null });
  return { requireTenant: t, requireWritableTenant: t };
});

const ADMIN = "adm-testplan-u";
const OTHER = "adm-testplan-other";
const SID = "adm-testplan-s";

d("plano de teste por conta (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let actions: typeof import("@/features/admin/test-plan-actions");
  let queries: typeof import("@/features/admin/queries");
  let flag: typeof import("@/features/billing/tenant-flag");
  let view: typeof import("@/features/billing/view");
  let closure: typeof import("@/features/billing/closure-run");
  let T: string;
  const before = process.env.BILLING_ENABLED;

  const tenant = async () => (await db`select * from tenants where id = ${T}`)[0];
  const subs = () => db`select * from billing_subscriptions where tenant_id = ${T}`;
  const set = (s: string, tenantId = T) => actions.setTestPlanAdminAction({ tenantId, state: s });

  beforeAll(async () => {
    assertTestDatabase();
    process.env.ADMIN_USER_IDS = ADMIN;
    delete process.env.BILLING_ENABLED;
    db = postgres(url!, { max: 1, onnotice: () => {} });
    await db`delete from "user" where id in (${ADMIN}, ${OTHER})`;
    await db`insert into "user" (id, name, email, "twoFactorEnabled") values (${ADMIN}, 'Dono', 'dono-tp@t.test', true), (${OTHER}, 'Outra', 'outra-tp@t.test', true)`;
    await db`insert into session (id, "expiresAt", token, "userId") values (${SID}, now() + interval '1 day', 'tok-testplan', ${ADMIN})`;
    actions = await import("@/features/admin/test-plan-actions");
    queries = await import("@/features/admin/queries");
    flag = await import("@/features/billing/tenant-flag");
    view = await import("@/features/billing/view");
    closure = await import("@/features/billing/closure-run");
  });
  afterAll(async () => {
    process.env.BILLING_ENABLED = before;
    await db`delete from tenants`;
    await db`delete from "user" where id in (${ADMIN}, ${OTHER})`;
    await db`delete from admin_audit_log where user_id = ${ADMIN}`;
    await db.end();
  });
  beforeEach(async () => {
    await db`delete from tenants`;
    await db`delete from admin_step_up`;
    await db`delete from admin_audit_log where user_id = ${ADMIN}`;
    await db`insert into admin_step_up (session_id, user_id) values (${SID}, ${ADMIN})`;
    [{ id: T }] = await db`insert into tenants (name) values ('Studio Exemplo') returning id`;
    state.session = { user: { id: ADMIN, twoFactorEnabled: true }, session: { id: SID } };
  });

  it("quem não é admin é negado (404) e nada é gravado", async () => {
    state.session = { user: { id: OTHER, twoFactorEnabled: true }, session: { id: "x" } };
    await expect(set("individual")).rejects.toThrow("NOT_FOUND");
    expect((await tenant()).billing_test).toBe(false);
    expect(await subs()).toHaveLength(0);
  });

  it("conta comum, com a chave desligada, não vê cobrança", async () => {
    expect(await flag.billingEnabledFor(T)).toBe(false);
    expect((await view.loadPlanView(T, "")).state).toBe("off");
  });

  it("plano Empresa: só essa conta passa a ver o plano ativo, sem Mercado Pago, e fica no registro", async () => {
    const [{ id: other }] = await db`insert into tenants (name) values ('Outro') returning id`;
    expect(await set("empresa_4_6")).toEqual({ ok: true, data: null });
    expect(await view.loadPlanView(T, "")).toMatchObject({ state: "active", planId: "empresa_4_6", amountCents: 21990 });
    expect((await subs())[0].mp_preapproval_id).toBeNull();
    expect(await flag.billingEnabledFor(other)).toBe(false);
    const audit = await db`select * from admin_audit_log where user_id = ${ADMIN} and action = 'test_plan_set'`;
    expect(audit).toHaveLength(1);
    expect(audit[0].target).toBe(T);
  });

  it("trocar de plano deixa uma assinatura só", async () => {
    await set("individual");
    await set("empresa_2_3");
    const s = await subs();
    expect(s).toHaveLength(1);
    expect(s[0].plan_id).toBe("empresa_2_3");
  });

  it("só consulta e encerrada", async () => {
    await set("read_only");
    expect((await view.loadPlanView(T, "")).state).toBe("read_only");
    expect((await tenant()).read_only_since).not.toBeNull();
    await set("closed");
    expect((await tenant()).closed_at).not.toBeNull();
  });

  it("desligar o teste limpa tudo da conta de teste", async () => {
    await set("read_only");
    await set("off");
    expect(await tenant()).toMatchObject({ billing_test: false, read_only_since: null, purge_at: null, closed_at: null });
    expect(await subs()).toHaveLength(0);
    expect((await view.loadPlanView(T, "")).state).toBe("off");
  });

  it("conta com assinatura real é recusada e nada muda", async () => {
    await db`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id)
      values (${T}, 'individual', 'month', 'active', 3990, 'pre-real')`;
    expect(await set("empresa_2_3")).toMatchObject({ ok: false });
    await set("off");
    expect((await tenant()).billing_test).toBe(false);
    expect(await subs()).toHaveLength(1);
    expect((await subs())[0].mp_preapproval_id).toBe("pre-real");
  });

  it("assinatura sem id do Mercado Pago em conta que não é de teste também é recusada", async () => {
    await db`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, payment_method)
      values (${T}, 'individual', 'month', 'active', 3990, 'pix')`;
    expect(await set("read_only")).toMatchObject({ ok: false });
    await set("off");
    expect(await subs()).toHaveLength(1);
  });

  it("estabelecimento que não existe ou estado inválido são recusados", async () => {
    expect(await set("individual", "00000000-0000-0000-0000-000000000000")).toMatchObject({ ok: false });
    expect(await set("gratis")).toMatchObject({ ok: false });
  });

  it("com a chave ligada depois, o job nunca avisa nem apaga a conta de teste", async () => {
    await set("read_only");
    await db`update tenants set purge_at = now() - interval '1 day' where id = ${T}`;
    const deps = { sendEmail: vi.fn(async () => true), purge: vi.fn(async () => {}), pushTenant: vi.fn(async () => 0) };
    expect(await closure.runAccountClosure(deps)).toMatchObject({ enteredReadOnly: 0, warned: 0, purged: 0 });
    await db`update tenants set purge_at = now() + interval '3 days' where id = ${T}`;
    expect(await closure.runAccountClosure(deps)).toMatchObject({ warned: 0 });
    expect(deps.purge).not.toHaveBeenCalled();
    expect(deps.sendEmail).not.toHaveBeenCalled();
    expect(deps.pushTenant).not.toHaveBeenCalled();
  });

  it("com a chave ligada, a conta de teste não abre cobrança de verdade", async () => {
    await set("read_only");
    owner.tenantId = T;
    process.env.BILLING_ENABLED = "true";
    const billing = await import("@/features/billing/actions");
    const unavailable = { ok: false, code: "BILLING_UNAVAILABLE" };
    const input = { planId: "individual", interval: "month", autoAgenda: false, payerEmail: "dona@t.test" };
    expect(await billing.startSubscriptionAction(input)).toMatchObject(unavailable);
    expect(await billing.switchToYearlyAction()).toMatchObject(unavailable);
    expect(await billing.changePlanAction(input)).toMatchObject(unavailable);
    delete process.env.BILLING_ENABLED;
    expect(await subs()).toHaveLength(1);
  });

  it("Começar de novo na conta de teste volta ao normal sem refazer a entrada", async () => {
    await db`insert into memberships (tenant_id, user_id, role, onboarding_done_at) values (${T}, ${OTHER}, 'owner', now())`;
    await set("closed");
    owner.tenantId = T;
    const billing = await import("@/features/billing/actions");
    expect(await billing.restartAccountAction()).toMatchObject({ ok: true });
    expect(await tenant()).toMatchObject({ billing_test: false, closed_at: null });
    const [m] = await db`select onboarding_done_at from memberships where tenant_id = ${T}`;
    expect(m.onboarding_done_at).not.toBeNull();
  });

  it("conta de teste que ganhou cobrança de verdade aparece travada, mas ainda pode voltar ao normal", async () => {
    await set("read_only");
    await db`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id)
      values (${T}, 'individual', 'month', 'pending', 3990, 'pre-pend')`;
    expect(await queries.getTestPlanAccounts()).toEqual([expect.objectContaining({ locked: true, test: true })]);
    expect(await set("off")).toEqual({ ok: true, data: null });
    expect(await tenant()).toMatchObject({ billing_test: false, read_only_since: null });
    expect(await subs()).toHaveLength(2);
  });

  it("a lista do admin mostra o estado de cada conta e Assinantes não conta a de teste", async () => {
    await set("empresa_7_10");
    expect(await queries.getTestPlanAccounts()).toEqual([
      expect.objectContaining({ tenantId: T, name: "Studio Exemplo", state: "empresa_7_10", locked: false }),
    ]);
    process.env.BILLING_ENABLED = "true";
    vi.resetModules();
    const live = await import("@/features/admin/queries");
    expect(await live.getOverview()).toHaveLength(0);
    delete process.env.BILLING_ENABLED;
  });
});
