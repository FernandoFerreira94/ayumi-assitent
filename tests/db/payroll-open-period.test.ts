// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Tx } from "@/db/client";

let me = { userId: "dona", tenantId: "", role: "owner" as const, professionalId: null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const TODAY = "2027-01-20";

d("período em aberto da profissional (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let actions: typeof import("@/features/payroll/actions");
  let q: typeof import("@/features/payroll/queries");
  let dbm: typeof import("@/db/client");
  const tenants: string[] = [];

  /** Salão novo (semanal) com uma profissional; `closedUntil` semeia um fechamento vazio anterior. */
  const salon = async (opts: { closedUntil?: string; rentMonth?: number } = {}) => {
    const [{ id: T }] = await admin`insert into tenants (name) values ('Salão Período') returning id`;
    tenants.push(T);
    me = { ...me, tenantId: T };
    await admin`insert into tenant_features (tenant_id, commission_enabled, payroll_period) values (${T}, true, 'weekly')`;
    const [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    const [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cli','+5511900000090') returning id`;
    const rent = opts.rentMonth ?? null;
    const [{ id: pro }] = await admin`insert into professionals (tenant_id, display_name, position, bond, salon_pct, rent_cents, rent_period, terms_saved_at)
      values (${T}, 'Duda', 0, ${rent ? "rent" : "partner"}, ${rent ? null : 50}, ${rent}, ${rent ? "month" : null}, now()) returning id`;
    if (opts.closedUntil) {
      await admin`insert into payroll_closings (tenant_id, professional_id, period_start, period_end, closed_by)
        values (${T}, ${pro}, ${opts.closedUntil}::date - 6, ${opts.closedUntil}, 'seed')`;
    }
    const appt = async (day: string, status = "done") => {
      const [{ id }] = await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
        values (${T}, ${cli}, ${svc}, ${pro}, ${day + "T10:00:00-03:00"}, ${day + "T11:00:00-03:00"}, 10000, ${status}) returning id`;
      return id as string;
    };
    const done = async (day: string) => {
      const id = await appt(day);
      await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions, occurred_at)
        values (${T}, ${cli}, ${id}, 'payment', 10000, 0, ${day + "T11:00:00-03:00"})`;
    };
    const deposit = async (paidOn: string, forDay: string) => {
      const id = await appt(forDay, "confirmed");
      await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions, occurred_at)
        values (${T}, ${cli}, ${id}, 'payment', 3000, 0, ${paidOn + "T11:00:00-03:00"})`;
    };
    const draft = (wrap: (tx: Tx) => Tx = (tx) => tx) =>
      dbm.withTenant(T, (tx) => q.draftOpenPeriodFor(wrap(tx), pro, null, TODAY));
    return { pro, appt, done, deposit, draft };
  };

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T12:00:00-03:00`));
    actions = await import("@/features/payroll/actions");
    q = await import("@/features/payroll/queries");
    dbm = await import("@/db/client");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
  });
  afterAll(async () => {
    vi.useRealTimers();
    for (const id of tenants) await admin`delete from tenants where id = ${id}`;
    await admin.end();
  });

  it("sem nenhum fechamento: começa na primeira atividade e dá para fazer o primeiro fechamento", async () => {
    const s = await salon();
    await s.done("2026-12-09");
    const d1 = (await s.draft())!;
    expect(d1).toMatchObject({ period: { start: "2026-12-07", end: "2026-12-13" }, closable: true });
    expect(await actions.closePeriod({ professionalId: s.pro, periodStart: "2026-12-07" })).toMatchObject({ ok: true });
    expect((await s.draft())!.period.start).toBe("2026-12-14");
  });

  it("sem fechamento, não volta mais que 62 dias: o que é mais antigo fica de fora", async () => {
    const s = await salon();
    await s.done("2026-08-05");
    await s.done("2026-12-09");
    const d1 = (await s.draft())!;
    expect(d1.period.start).toBe("2026-12-07");
    // 20/01 - 62 dias = 19/11: os períodos vazios desde a semana dele são gravados ao fechar
    expect(d1.skipped.map((p) => p.start)).toEqual(["2026-11-16", "2026-11-23", "2026-11-30"]);
  });

  it("sem fechamento, o sinal recebido também conta como primeira atividade", async () => {
    const s = await salon();
    await s.deposit("2026-12-02", "2027-02-03");
    await s.done("2026-12-09");
    expect((await s.draft())!.skipped.map((p) => p.start)).toEqual(["2026-11-30"]);
  });

  it("sem fechamento e sem atividade: o período de hoje", async () => {
    const s = await salon();
    expect(await s.draft()).toMatchObject({ period: { start: "2027-01-18", end: "2027-01-24" }, line: null, skipped: [] });
  });

  it("ajuste avulso não volta a um período antigo vazio: entra no período com atendimento", async () => {
    const s = await salon({ closedUntil: "2026-11-29" });
    await s.done("2026-12-09");
    expect(await actions.addAdjustment(s.pro, -1000, "Vale")).toMatchObject({ ok: true });
    const d1 = (await s.draft())!;
    expect(d1.period.start).toBe("2026-12-07");
    expect(d1.line).toMatchObject({ adjustCents: -1000, totalCents: 4000 });
    expect(d1.skipped.map((p) => p.start)).toEqual(["2026-11-30"]);
  });

  it("ajuste avulso sem atividade depois fica no primeiro período em aberto", async () => {
    const s = await salon({ closedUntil: "2026-11-29" });
    expect(await actions.addAdjustment(s.pro, 1000, "Bônus")).toMatchObject({ ok: true });
    expect(await s.draft()).toMatchObject({ period: { start: "2026-11-30" }, line: { totalCents: 1000 }, skipped: [] });
  });

  it("aluguel do mês numa semana sem atendimento não é pulado", async () => {
    const s = await salon({ closedUntil: "2026-12-06", rentMonth: 15000 });
    // Sem pagamento: dinheiro num período já fechado viraria correção
    await s.appt("2026-12-02");
    await s.done("2027-01-12");
    expect(await s.draft()).toMatchObject({ period: { start: "2026-12-28" }, line: { rentCents: 15000 } });
  });

  it("o número de consultas não cresce com os períodos vazios pulados", async () => {
    const queries = async (closedUntil: string) => {
      const s = await salon({ closedUntil });
      await s.done("2026-12-09");
      let count = 0;
      const d1 = await s.draft(
        (tx) =>
          new Proxy(tx, {
            get(target, key) {
              const value = Reflect.get(target, key);
              if (key !== "select" && key !== "execute") return typeof value === "function" ? value.bind(target) : value;
              return (...args: unknown[]) => {
                count++;
                return (value as (...a: unknown[]) => unknown).apply(target, args);
              };
            },
          }),
      );
      expect(d1!.period.start).toBe("2026-12-07");
      return count;
    };
    expect(await queries("2025-08-31")).toBe(await queries("2026-08-30"));
  });
});
