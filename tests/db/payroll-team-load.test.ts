// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("aba Equipe de Pagamentos (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, bia: string, elis: string, oldLine: string;
  let load: typeof import("@/features/payroll/team-load");

  const owner = () => ({ userId: "dona", tenantId: T, role: "owner" as const, professionalId: null });

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-16T12:00:00-03:00"));
    load = await import("@/features/payroll/team-load");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values ('Salão Aba Equipe') returning id`;
    await admin`insert into tenant_features (tenant_id, commission_enabled, payroll_period) values (${T}, true, 'semimonthly')`;
    const [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    const [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cli','+5511900000090') returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position, bond, commission_pct, terms_saved_at, payout_method, payout_details)
      values (${T},'Bia',0,'employee',40, now(), 'pix', '+5511988884321') returning id`;
    [{ id: elis }] = await admin`insert into professionals (tenant_id, display_name, position, bond, rent_cents, rent_period, terms_saved_at)
      values (${T},'Elis',1,'rent',15000,'week', now()) returning id`;
    // Fechamento antigo (maio) com linha ainda a pagar: continua alcançável, mesmo fora do período atual
    const [{ id: old }] = await admin`insert into payroll_closings (tenant_id, professional_id, period_start, period_end, closed_by)
      values (${T}, ${bia}, '2026-05-01', '2026-05-15', 'seed') returning id`;
    [{ id: oldLine }] = await admin`insert into payroll_lines (tenant_id, closing_id, professional_id, bond, appointments, received_cents, share_cents, rent_cents, adjust_cents, total_cents, direction, detail)
      values (${T}, ${old}, ${bia}, 'employee', 1, 10000, 4000, 0, 0, 4000, 'pay', '{"services":[],"days":[]}') returning id`;
    await admin`insert into payroll_closings (tenant_id, professional_id, period_start, period_end, closed_by)
      values (${T}, ${elis}, '2026-11-16', '2026-11-30', 'seed')`;
    // Último fechado (16 a 30/nov) já pago em dezembro
    const [{ id: paid }] = await admin`insert into payroll_closings (tenant_id, professional_id, period_start, period_end, closed_by, status)
      values (${T}, ${bia}, '2026-11-16', '2026-11-30', 'seed', 'settled') returning id`;
    await admin`insert into payroll_lines (tenant_id, closing_id, professional_id, bond, appointments, received_cents, share_cents, rent_cents, adjust_cents, total_cents, direction, detail, status, paid_at, paid_method)
      values (${T}, ${paid}, ${bia}, 'employee', 3, 30000, 12000, 0, 0, 12000, 'pay', '{"services":[],"days":[]}', 'paid', '2026-12-01T12:00:00-03:00', 'pix')`;
    // O atendimento daquele período, para não virar correção
    const [{ id: nov }] = await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${T}, ${cli}, ${svc}, ${bia}, '2026-11-20T10:00:00-03:00', '2026-11-20T11:00:00-03:00', 30000, 'done') returning id`;
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions) values (${T}, ${cli}, ${nov}, 'payment', 30000, 0)`;
    const [{ id }] = await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${T}, ${cli}, ${svc}, ${bia}, '2026-12-02T10:00:00-03:00', '2026-12-02T11:00:00-03:00', 10000, 'done') returning id`;
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions) values (${T}, ${cli}, ${id}, 'payment', 10000, 0)`;
    await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${T}, ${cli}, ${svc}, ${elis}, '2026-12-10T10:00:00-03:00', '2026-12-10T11:00:00-03:00', 10000, 'done')`;
  });
  afterAll(async () => {
    vi.useRealTimers();
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("D1: nada do que quem aluga recebeu dos clientes sai do servidor para a dona", async () => {
    const v = (await load.loadTeamPayments(owner()))!;
    const lines = [...v.rows.flatMap((r) => [r.draft, r.closed]), ...v.paidThisMonth, ...v.history].filter(
      (l) => l && l.bond === "rent",
    );
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) {
      expect(l).toMatchObject({ receivedCents: 0, shareCents: 0, appointments: 0, detail: { services: [], days: [] } });
    }
  });

  it("traz o fechado a pagar (de qualquer data), o período em aberto, o a receber e os pagos do mês", async () => {
    const v = (await load.loadTeamPayments(owner()))!;
    const rows = v.rows.map((r) => [r.name, r.status, r.direction, r.totalCents, r.lineId != null, r.period.start]);
    expect(rows).toEqual([
      ["Bia", "closed_due", "pay", 4000, true, "2026-05-01"],
      ["Bia", "due_today", "pay", 4000, false, "2026-12-01"],
      ["Elis", "receive", "receive", 15000, false, "2026-12-01"],
    ]);
    expect(v.rows[0]!.lineId).toBe(oldLine);
    expect(v.totalPayCents).toBe(8000);
    expect(v.dueThisWeek).toBe(2);
    expect(v.paidThisMonth.map((l) => [l.name, l.totalCents, l.period.start])).toEqual([["Bia", 12000, "2026-11-16"]]);
    expect(v.history.map((l) => l.period.start)).toEqual(["2026-11-16", "2026-05-01"]);
    expect(v.payouts[bia]).toMatchObject({ method: "pix" });
    expect(v.rows[1]!.draft).toMatchObject({ shareCents: 4000 });
    expect(v.rows[1]!.rate).toBe("comissão 40%");
  });

  it("gerente, profissional e comissão desligada: null", async () => {
    expect(await load.teamPaymentsOn(owner())).toBe(true);
    expect(await load.teamPaymentsOn({ ...owner(), role: "admin" })).toBe(false);
    expect(await load.loadTeamPayments({ ...owner(), role: "admin" })).toBeNull();
    expect(await load.loadTeamPayments({ ...owner(), role: "professional", professionalId: bia })).toBeNull();
    await admin`update tenant_features set commission_enabled = false where tenant_id = ${T}`;
    expect(await load.loadTeamPayments(owner())).toBeNull();
  });
});
