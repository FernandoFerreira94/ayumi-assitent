// @vitest-environment node
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const session = { tenantId: "", userId: "u-vagas", userEmail: "vagas@teste.local", role: "owner" as "owner" | "admin", professionalId: null };
vi.mock("@/lib/tenant", () => {
  const t = async () => ({ ...session, userName: "Dona" });
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Limite de pessoas pelo plano e troca grátis enquanto a cobrança está desligada. */
d("vagas pelo plano (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let db: typeof import("@/db/client");
  let team: typeof import("@/features/team/core");
  let setFreePlanAction: typeof import("@/features/billing/free-plan-action").setFreePlanAction;
  let T: string;

  const add = (name: string) => db.withTenant(T, (tx) => team.createProfessional(tx, T, { name }));
  const pros = async (n: number, active = true) => {
    for (let i = 0; i < n; i++)
      await admin`insert into professionals (tenant_id, display_name, position, active) values (${T}, ${`P${active}${i}`}, ${i}, ${active})`;
  };
  const activeCount = async () =>
    (await admin`select count(*)::int as n from professionals where tenant_id = ${T} and active`)[0]!.n as number;
  const setPlan = (plan: string) => admin`update tenants set plan = ${plan} where id = ${T}`;
  const planOf = async () => (await admin`select plan from tenants where id = ${T}`)[0]!.plan;
  const subscribe = (plan: string) =>
    admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
          values (${T}, ${plan}, 'month', 'active', 1000)`;

  beforeAll(async () => {
    assertTestDatabase();
    db = await import("@/db/client");
    team = await import("@/features/team/core");
    ({ setFreePlanAction } = await import("@/features/billing/free-plan-action"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
  });
  beforeEach(async () => {
    vi.stubEnv("BILLING_ENABLED", "");
    vi.stubEnv("BILLING_CHECKOUT_ENABLED", "");
    vi.stubEnv("BILLING_COURTESY_EMAILS", "");
    [{ id: T }] = await admin`insert into tenants (name) values ('Salão Vagas') returning id`;
    session.tenantId = T;
    session.role = "owner";
    await admin`insert into "user" (id, name, email) values ('u-vagas', 'Dona', 'vagas@teste.local') on conflict do nothing`;
    await admin`insert into memberships (user_id, tenant_id, role) values ('u-vagas', ${T}, 'owner') on conflict do nothing`;
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await admin`delete from tenants where id = ${T}`;
  });
  afterAll(async () => {
    await admin`delete from "user" where id = 'u-vagas'`;
    await admin.end();
  });

  it("Individual não cria a 2ª e continua Individual", async () => {
    await pros(1);
    expect(await add("Bia")).toEqual({ ok: false, code: "BILLING_SEATS_FULL", field: "1" });
    expect(await activeCount()).toBe(1);
    expect(await planOf()).toBe("individual");
  });

  it("reativar também respeita o limite", async () => {
    await pros(1);
    const [p] = await admin`insert into professionals (tenant_id, display_name, position, active) values (${T}, 'Volta', 1, false) returning id`;
    const r = await db.withTenant(T, (tx) => team.activateProfessional(tx, T, p!.id));
    expect(r).toEqual({ ok: false, code: "BILLING_SEATS_FULL", field: "1" });
  });

  it("duas criações juntas na última vaga: só uma entra", async () => {
    await setPlan("empresa");
    await subscribe("empresa_2_3");
    await pros(2);
    const res = await Promise.all([add("Bia"), add("Carla")]);
    expect(res.filter((r) => r.ok)).toHaveLength(1);
    expect(res.find((r) => !r.ok)).toMatchObject({ code: "BILLING_SEATS_FULL", field: "3" });
    expect(await activeCount()).toBe(3);
  });

  it("conta com 4 ativas no limite 3: ninguém sai, mas a 5ª não entra", async () => {
    await setPlan("empresa");
    await subscribe("empresa_2_3");
    await pros(4);
    expect(await add("Quinta")).toMatchObject({ ok: false, code: "BILLING_SEATS_FULL", field: "3" });
    expect(await activeCount()).toBe(4);
  });

  it("troca grátis: com a cobrança desligada, vira Empresa", async () => {
    await pros(1);
    expect(await setFreePlanAction({ kind: "empresa" })).toMatchObject({ ok: true });
    expect(await planOf()).toBe("empresa");
  });

  it("cobrança ligada: não troca de graça; em cortesia, troca", async () => {
    vi.stubEnv("BILLING_ENABLED", "true");
    expect(await setFreePlanAction({ kind: "empresa" })).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
    expect(await planOf()).toBe("individual");
    vi.stubEnv("BILLING_COURTESY_EMAILS", "vagas@teste.local");
    expect(await setFreePlanAction({ kind: "empresa" })).toMatchObject({ ok: true });
    expect(await planOf()).toBe("empresa");
  });

  it("com assinatura vigente não troca de graça: o plano segue o que é pago", async () => {
    await subscribe("individual");
    expect(await setFreePlanAction({ kind: "empresa" })).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
    expect(await planOf()).toBe("individual");
  });

  const pendingLink = (plan: string, status = "pending", mp: string | null = "pre-pend") =>
    admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id)
          values (${T}, ${plan}, 'month', ${status}, 3990, ${mp})`;

  it("link pagável de um plano menor já limita a equipe, com recado próprio", async () => {
    await setPlan("empresa");
    await pros(1);
    await pendingLink("individual");
    expect(await add("Bia")).toEqual({ ok: false, code: "BILLING_SEATS_PENDING", field: "1" });
    expect(await activeCount()).toBe(1);
  });

  it("pendente vencida, cancelada ou que nunca ganhou link não limita", async () => {
    await setPlan("empresa");
    await pros(1);
    await pendingLink("individual", "expired", "pre-a");
    await pendingLink("individual", "canceled", "pre-b");
    await pendingLink("individual", "pending", null);
    expect(await add("Bia")).toMatchObject({ ok: true });
  });

  it("plano já cheio segue com o recado de sempre, mesmo com pendente", async () => {
    await pros(1);
    await pendingLink("individual");
    expect(await add("Bia")).toEqual({ ok: false, code: "BILLING_SEATS_FULL", field: "1" });
  });

  describe("cadastro do pagamento aberto e Empresa fora de venda", () => {
    beforeEach(() => {
      vi.stubEnv("BILLING_CHECKOUT_ENABLED", "true");
    });

    it("não há ida grátis para o Empresa", async () => {
      expect(await setFreePlanAction({ kind: "empresa" })).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
      expect(await planOf()).toBe("individual");
    });

    it("conta de teste também não troca", async () => {
      vi.stubEnv("BILLING_CHECKOUT_ENABLED", "");
      await admin`update tenants set billing_test = true where id = ${T}`;
      expect(await setFreePlanAction({ kind: "empresa" })).toMatchObject({ ok: false, code: "BILLING_UNAVAILABLE" });
      expect(await planOf()).toBe("individual");
    });
  });

  it("só existe a ida para o Empresa; a gerente não troca", async () => {
    await setPlan("empresa");
    for (const kind of ["individual", "ouro"])
      expect(await setFreePlanAction({ kind })).toMatchObject({ ok: false, code: "VALIDATION" });
    session.role = "admin";
    expect(await setFreePlanAction({ kind: "empresa" })).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await planOf()).toBe("empresa");
  });
});
