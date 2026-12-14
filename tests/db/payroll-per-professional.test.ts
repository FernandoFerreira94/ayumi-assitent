// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let me = { userId: "dona", tenantId: "", role: "owner" as "owner" | "admin", professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const at = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00-03:00`));

d("fechamento por profissional (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, cli: string, bia: string, carla: string, elis: string;
  let actions: typeof import("@/features/payroll/actions");
  let q: typeof import("@/features/payroll/queries");
  let dbm: typeof import("@/db/client");

  const appt = async (prof: string, day: string, cents: number, payee = "salon") => {
    const [{ id }] = await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${T}, ${cli}, ${svc}, ${prof}, ${day + "T10:00:00-03:00"}, ${day + "T11:00:00-03:00"}, ${cents}, 'done') returning id`;
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions, payee)
      values (${T}, ${cli}, ${id}, 'payment', ${cents}, 0, ${payee})`;
    return id as string;
  };
  const draft = (pro: string) => dbm.withTenant(T, (tx) => q.draftOpenPeriodFor(tx, pro, null, "2026-12-31"));

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at("2026-12-31");
    actions = await import("@/features/payroll/actions");
    q = await import("@/features/payroll/queries");
    dbm = await import("@/db/client");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values ('Salão Por Profissional') returning id`;
    me = { ...me, tenantId: T };
    await admin`insert into tenant_features (tenant_id, commission_enabled, payroll_period) values (${T}, true, 'monthly')`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cli','+5511900000088') returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position, bond, salon_pct, terms_saved_at, payroll_period)
      values (${T},'Bia',0,'partner',50, now(), 'semimonthly') returning id`;
    [{ id: carla }] = await admin`insert into professionals (tenant_id, display_name, position, bond, commission_pct, terms_saved_at, payroll_period)
      values (${T},'Carla',1,'employee',50, now(), 'weekly') returning id`;
    [{ id: elis }] = await admin`insert into professionals (tenant_id, display_name, position, bond, rent_cents, rent_period, terms_saved_at)
      values (${T},'Elis',2,'rent',15000,'month', now()) returning id`;
    // Fechamento antigo do salão inteiro: 1 a 30 de novembro
    await admin`insert into payroll_closings (tenant_id, period_start, period_end, closed_by) values (${T}, '2026-11-01', '2026-11-30', 'seed')`;
    await appt(bia, "2026-12-02", 10000);
    await appt(carla, "2026-12-02", 10000);
    await appt(elis, "2026-12-03", 8000);
    await appt(elis, "2026-12-04", 9000, "professional");
  });
  afterAll(async () => {
    vi.useRealTimers();
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("cada uma no seu período, começando no dia seguinte ao fechamento antigo", async () => {
    expect((await draft(bia))!.period).toEqual({ start: "2026-12-01", end: "2026-12-15" });
    expect((await draft(carla))!.period).toEqual({ start: "2026-12-01", end: "2026-12-06" });
    expect((await draft(elis))!.period).toEqual({ start: "2026-12-01", end: "2026-12-31" });
  });

  it("fechar uma não mexe nas outras; o ajuste avulso vai só no dela; o segundo toque é ALREADY_CLOSED", async () => {
    expect(await actions.addAdjustment(bia, -1000, "Vale")).toMatchObject({ ok: true });
    expect(await actions.addAdjustment(carla, 500, "Bônus")).toMatchObject({ ok: true });
    const both = await Promise.all([
      actions.closePeriod({ professionalId: bia, periodStart: "2026-12-01" }),
      actions.closePeriod({ professionalId: bia, periodStart: "2026-12-01" }),
    ]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toMatchObject({ code: "ALREADY_CLOSED" });
    const lines = await admin`select professional_id, total_cents from payroll_lines where tenant_id = ${T}`;
    expect(lines).toEqual([expect.objectContaining({ professional_id: bia, total_cents: 4000 })]);
    const [pending] = await admin`select professional_id from payroll_adjustments where tenant_id = ${T} and closing_id is null`;
    expect(pending!.professional_id).toBe(carla);
    expect((await draft(carla))!.period.start).toBe("2026-12-01");
    expect((await draft(bia))!.period).toEqual({ start: "2026-12-16", end: "2026-12-31" });
  });

  it("profissional sem atendimento no período também avança", async () => {
    const r = await actions.closePeriod({ early: true, professionalId: bia, periodStart: "2026-12-16" });
    expect(r).toMatchObject({ ok: true, data: { lineId: null } });
    expect((await draft(bia))!.period.start).toBe("2027-01-01");
  });

  it("aluguel fechado com dinheiro no salão não gera correção depois", async () => {
    const r = await actions.closePeriod({ early: true, professionalId: elis, periodStart: "2026-12-01" });
    expect(r).toMatchObject({ ok: true });
    const [line] = await admin`select total_cents, direction from payroll_lines where professional_id = ${elis}`;
    expect(line).toMatchObject({ total_cents: 7000, direction: "receive" });
    const next = (await draft(elis))!;
    expect(next.line?.adjustments ?? []).toEqual([]);
  });

  it("atendimento corrigido depois cai no próximo fechamento da mesma profissional", async () => {
    await appt(elis, "2026-12-05", 2000);
    const next = (await draft(elis))!;
    expect(next.line!.adjustments).toEqual([expect.objectContaining({ amountCents: 2000, source: "correction" })]);
    expect((await draft(carla))!.line!.adjustments.filter((a) => a.source === "correction")).toEqual([]);
  });

  it("período próprio: só a dona troca; null volta ao do salão", async () => {
    const { setProfessionalPeriod } = await import("@/features/team/actions");
    me = { ...me, role: "admin" };
    expect(await setProfessionalPeriod(carla, "monthly")).toMatchObject({ ok: false, code: "FORBIDDEN" });
    me = { ...me, role: "owner" };
    expect(await setProfessionalPeriod(carla, null)).toMatchObject({ ok: true });
    expect((await draft(carla))!.period.end).toBe("2026-12-31");
    const periods = await dbm.withTenant(T, (tx) => q.payrollPeriodsOf(tx, "2026-12-31", bia));
    expect(periods).toMatchObject({ open: { start: "2027-01-01", end: "2027-01-15" }, last: { start: "2026-12-16" } });
  });
});
