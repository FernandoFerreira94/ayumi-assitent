// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

// Sessão simulada; guard, registro, regra e banco são de verdade.
const state = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/session", () => ({
  requireSession: async () => ({ user: { id: state.userId }, session: { id: "s" } }),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const ADMIN = "adm-accplan-u";
const OWNER = "adm-accplan-dona";

d("plano da conta pelo admin (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let set: (plan: string, tenantId?: string) => Promise<unknown>;
  let T: string;
  const planOf = async () => (await db`select plan from tenants where id = ${T}`)[0]!.plan;
  const pros = async (n: number, active = true) => {
    for (let i = 0; i < n; i++)
      await db`insert into professionals (tenant_id, display_name, position, active) values (${T}, ${`P${active}${i}`}, ${i}, ${active})`;
  };

  beforeAll(async () => {
    assertTestDatabase();
    vi.stubEnv("ADMIN_USER_IDS", ADMIN);
    db = postgres(url!, { max: 1, onnotice: () => {} });
    const { setAccountPlanAdminAction } = await import("@/features/admin/account-plan-actions");
    set = (plan, tenantId = T) => setAccountPlanAdminAction({ tenantId, plan });
  });
  beforeEach(async () => {
    state.userId = ADMIN;
    await db`delete from tenants where name = 'Plano Admin'`;
    await db`delete from admin_audit_log where user_id = ${ADMIN}`;
    [{ id: T }] = await db`insert into tenants (name) values ('Plano Admin') returning id`;
  });
  afterAll(async () => {
    await db`delete from tenants where name = 'Plano Admin'`;
    await db`delete from admin_audit_log where user_id = ${ADMIN}`;
    vi.unstubAllEnvs();
    await db.end();
  });

  it("a dona da conta (não é admin) é negada e o plano não muda", async () => {
    state.userId = OWNER;
    await expect(set("empresa")).rejects.toThrow("NOT_FOUND");
    expect(await planOf()).toBe("individual");
  });

  it("o admin muda para o Empresa e volta, com registro de cada mudança", async () => {
    expect(await set("empresa")).toEqual({ ok: true, data: null });
    expect(await planOf()).toBe("empresa");
    expect(await set("individual")).toEqual({ ok: true, data: null });
    expect(await planOf()).toBe("individual");
    const log = await db`select target from admin_audit_log where user_id = ${ADMIN} and action = 'account_plan_set' order by id`;
    expect(log.map((l) => l.target)).toEqual([`${T}:empresa`, `${T}:individual`]);
  });

  it("não volta ao Individual com 2 ativas; desativada não conta", async () => {
    await set("empresa");
    await pros(2);
    expect(await set("individual")).toEqual({ ok: false, code: "ADMIN_PLAN_TEAM" });
    expect(await planOf()).toBe("empresa");
    await db`update professionals set active = false where tenant_id = ${T} and position = 1`;
    expect(await set("individual")).toMatchObject({ ok: true });
  });

  it("plano inválido e conta que não existe são recusados", async () => {
    expect(await set("ouro")).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await set("empresa", "00000000-0000-0000-0000-000000000000")).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });
});
