// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let me = { userId: "", tenantId: "", role: "owner" as "owner" | "admin" | "professional", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Configuração do fechamento: período em Recursos e "Como recebe" de cada profissional (migration 0100). */
d("fechamento: período e Como recebe (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, X: string, bia: string, alheia: string;
  let salon: typeof import("@/features/salon/actions");
  let team: typeof import("@/features/team/actions");
  let core: typeof import("@/features/team/core");
  let features: typeof import("@/features/salon/features");
  let dbm: typeof import("@/db/client");
  let dates: typeof import("@/lib/dates");
  let period: typeof import("@/features/payroll/period");
  const sfx = Date.now();

  const asOwner = () => (me = { userId: "d", tenantId: T, role: "owner", professionalId: null });
  const row = async () =>
    (await admin`select payroll_period, payroll_anchor::text as anchor from tenant_features where tenant_id = ${T}`)[0];

  beforeAll(async () => {
    salon = await import("@/features/salon/actions");
    team = await import("@/features/team/actions");
    core = await import("@/features/team/core");
    features = await import("@/features/salon/features");
    dbm = await import("@/db/client");
    dates = await import("@/lib/dates");
    period = await import("@/features/payroll/period");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Fech " + sfx}) returning id`;
    [{ id: X }] = await admin`insert into tenants (name) values (${"Outro Fech " + sfx}) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',0) returning id`;
    [{ id: alheia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${X},'Alheia',0) returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${X})`;
    await admin.end();
  });

  it("sem linha: período mensal e sem âncora", async () => {
    const f = await dbm.withTenant(T, (tx) => features.getFeatures(tx));
    expect(f).toMatchObject({ payrollPeriod: "monthly", payrollAnchor: null });
  });

  it("dona grava o período e lê de volta", async () => {
    asOwner();
    expect(await salon.setPayrollPeriod("weekly")).toMatchObject({ ok: true });
    expect(await dbm.withTenant(T, (tx) => features.getFeatures(tx))).toMatchObject({
      payrollPeriod: "weekly",
      payrollAnchor: null,
    });
    expect(await salon.setPayrollPeriod("semimonthly")).toMatchObject({ ok: true });
    expect((await row())!.payroll_period).toBe("semimonthly");
  });

  it("biweekly sem âncora grava a segunda da semana atual", async () => {
    asOwner();
    expect(await salon.setPayrollPeriod("biweekly")).toMatchObject({ ok: true });
    const today = dates.todayStr();
    const monday = period.periodContaining(today, "weekly", null).start;
    expect(await row()).toMatchObject({ payroll_period: "biweekly", anchor: monday });
  });

  it("biweekly com âncora usa a escolhida; outro período zera a âncora; âncora inválida é VALIDATION", async () => {
    asOwner();
    expect(await salon.setPayrollPeriod("biweekly", "2026-12-07")).toMatchObject({ ok: true });
    expect((await row())!.anchor).toBe("2026-12-07");
    expect(await salon.setPayrollPeriod("biweekly", "07/12/2026")).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await salon.setPayrollPeriod("monthly")).toMatchObject({ ok: true });
    expect(await row()).toMatchObject({ payroll_period: "monthly", anchor: null });
    expect(await salon.setPayrollPeriod("anual" as never)).toMatchObject({ ok: false, code: "VALIDATION" });
  });

  it("com a comissão desligada a ação ainda grava", async () => {
    asOwner();
    await salon.saveFeatures({ commissionEnabled: false });
    expect(await salon.setPayrollPeriod("weekly")).toMatchObject({ ok: true });
    expect((await row())!.payroll_period).toBe("weekly");
  });

  it("gerente e profissional recebem FORBIDDEN no período", async () => {
    for (const role of ["admin", "professional"] as const) {
      me = { userId: "u", tenantId: T, role, professionalId: role === "professional" ? bia : null };
      expect(await salon.setPayrollPeriod("monthly")).toMatchObject({ ok: false, code: "FORBIDDEN" });
    }
    expect((await row())!.payroll_period).toBe("weekly");
  });

  it("dona grava Como recebe da profissional e lê; dinheiro limpa o detalhe", async () => {
    asOwner();
    expect(await team.savePayout(bia, { method: "pix", details: "bia@x.com" })).toMatchObject({ ok: true });
    let m = await dbm.withTenant(T, (tx) => core.listPayouts(tx));
    expect(m.get(bia)).toEqual({ method: "pix", details: "bia@x.com" });
    expect(await team.savePayout(bia, { method: "cash", details: "x" })).toMatchObject({ ok: true });
    m = await dbm.withTenant(T, (tx) => core.listPayouts(tx));
    expect(m.get(bia)).toEqual({ method: "cash", details: null });
  });

  it("Como recebe: validação, FORBIDDEN para gerente e profissional, e não alcança outro salão", async () => {
    asOwner();
    expect(await team.savePayout(bia, { method: "pix", details: "" })).toMatchObject({
      ok: false,
      code: "VALIDATION",
      field: "details",
    });
    expect(await team.savePayout(alheia, { method: "cash", details: null })).toMatchObject({ ok: false, code: "NOT_FOUND" });
    await team.savePayout(bia, { method: "pix", details: "bia@x.com" });
    for (const role of ["admin", "professional"] as const) {
      me = { userId: "u", tenantId: T, role, professionalId: role === "professional" ? bia : null };
      expect(await team.savePayout(bia, { method: "cash", details: null })).toMatchObject({ ok: false, code: "FORBIDDEN" });
    }
    const [r] = await admin`select payout_method, payout_details from professionals where id = ${bia}`;
    expect(r).toEqual({ payout_method: "pix", payout_details: "bia@x.com" });
  });

  it("Baixar meus dados traz forma e dados de pagamento; excluir a conta apaga junto", async () => {
    asOwner();
    const { exportTenantData } = await import("@/features/salon/export-data");
    const files = await exportTenantData(T);
    expect(files.equipe).toContain("bia@x.com");
    expect(files.equipe).toContain("Bia;Pix;bia@x.com");
    await admin`delete from tenants where id = ${X}`; // cascata leva a profissional e o dado
    expect(await admin`select 1 from professionals where id = ${alheia}`).toHaveLength(0);
  });
});
