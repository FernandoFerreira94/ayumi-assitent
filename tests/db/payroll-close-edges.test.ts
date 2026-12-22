// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let me = { userId: "dona", tenantId: "", role: "owner" as const, professionalId: null as string | null };
vi.mock("@/lib/tenant", () => {
  const t = vi.fn(async () => ({ ...me, userName: "x", userEmail: "x@x.com" }));
  return { requireTenant: t, requireWritableTenant: t };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

type Salon = { t: string; svc: string; cli: string };

/** Bordas do fechamento. Cada teste cria o próprio salão: nada depende da ordem nem do estado de outro. */
d("fechamento: bordas (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let actions: typeof import("@/features/payroll/actions");
  let q: typeof import("@/features/payroll/queries");
  let dbm: typeof import("@/db/client");
  const salons: string[] = [];
  const sfx = Date.now();

  const at = (date: string) => vi.setSystemTime(new Date(`${date}T15:00:00-03:00`));
  const preview = async (S: Salon) => (await q.previewClosing({ ...me, tenantId: S.t }))!;
  const close = (professionalId: string, periodStart: string, early?: boolean) => actions.closePeriod({ professionalId, periodStart, early });

  const salon = async (period = "semimonthly"): Promise<Salon> => {
    const [{ id: t }] = await admin`insert into tenants (name) values (${`Bordas ${sfx} ${salons.length}`}) returning id`;
    salons.push(t);
    await admin`insert into tenant_features (tenant_id, commission_enabled, payroll_period) values (${t}, true, ${period})`;
    const [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${t},'Corte',60,10000) returning id`;
    const [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${t},'Cli',${"+5511" + String(sfx).slice(-9)}) returning id`;
    me = { ...me, tenantId: t };
    return { t, svc, cli };
  };
  const pro = async (S: Salon, name: string, fields: Record<string, unknown>, saved = true) => {
    const [{ id }] = await admin`insert into professionals ${admin({ tenant_id: S.t, display_name: name, position: 0, terms_saved_at: saved ? new Date() : null, ...fields })} returning id`;
    return id as string;
  };
  const appt = async (S: Salon, prof: string, day: string, paid: number, status = "done") => {
    const [{ id }] =
      await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${S.t}, ${S.cli}, ${S.svc}, ${prof}, ${day + "T10:00:00-03:00"}::timestamptz, ${day + "T11:00:00-03:00"}::timestamptz, ${paid}, ${status}) returning id`;
    if (paid) await ledger(S, id, "payment", paid);
    return id as string;
  };
  const ledger = (S: Salon, appointmentId: string, kind: string, cents: number) =>
    admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions)
      values (${S.t}, ${S.cli}, ${appointmentId}, ${kind}, ${cents}, 0)`;
  const seedClosing = async (S: Salon, start: string, end: string) =>
    (await admin`insert into payroll_closings (tenant_id, period_start, period_end, closed_by) values (${S.t}, ${start}, ${end}, 'seed') returning id`)[0]!
      .id as string;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    actions = await import("@/features/payroll/actions");
    q = await import("@/features/payroll/queries");
    dbm = await import("@/db/client");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
  });
  afterAll(async () => {
    vi.useRealTimers();
    if (salons.length) await admin`delete from tenants where id in ${admin(salons)}`;
    await admin.end();
  });

  it("closePeriod exige profissional, periodStart em data válida e early booleano", async () => {
    const S = await salon();
    at("2026-12-16");
    const professionalId = await pro(S, "Bia", { bond: "partner", salon_pct: 60 });
    for (const bad of [
      { professionalId },
      { professionalId, periodStart: "01/12/2026" },
      { professionalId, periodStart: "2026-13-40" },
      { professionalId, periodStart: "2026-12-01", early: "sim" },
      { periodStart: "2026-12-01" },
      { professionalId: "nao-e-id", periodStart: "2026-12-01" },
    ])
      expect(await actions.closePeriod(bad as never)).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await admin`select 1 from payroll_closings where tenant_id = ${S.t}`).toHaveLength(0);
  });

  it("não fecha período futuro nem com early", async () => {
    const S = await salon();
    const bia = await pro(S, "Bia", { bond: "partner", salon_pct: 60 });
    await seedClosing(S, "2026-12-16", "2026-12-31");
    at("2026-12-20");
    const draft = await dbm.withTenant(S.t, (tx) => q.draftOpenPeriodFor(tx, bia, null, "2026-12-20"));
    expect(draft!.period.start).toBe("2027-01-01");
    expect(await close(bia, "2027-01-01", true)).toMatchObject({ ok: false, code: "NOT_YET" });
  });

  it("ajuste exige vínculo salvo", async () => {
    const S = await salon();
    const sem = await pro(S, "Sem vínculo", { bond: "employee" }, false);
    const com = await pro(S, "Com vínculo", { bond: "employee" });
    expect(await actions.addAdjustment(sem, 1000, "Bônus")).toMatchObject({ ok: false, code: "VALIDATION", field: "professionalId" });
    expect(await actions.addAdjustment(com, 1000, "Bônus")).toMatchObject({ ok: true });
  });

  it("quem fica fora da folha: nada a acertar e ajustes que se anulam; falta com sinal retido entra", async () => {
    const S = await salon();
    await seedClosing(S, "2026-11-16", "2026-11-30");
    const bia = await pro(S, "Bia", { bond: "partner", salon_pct: 60 });
    const dani = await pro(S, "Dani", { bond: "employee" }); // sem comissão: recebido, parte zero
    const eva = await pro(S, "Eva", { bond: "employee", commission_pct: 50 });
    const falta = await appt(S, bia, "2026-12-05", 2000, "no_show");
    await ledger(S, falta, "retained", 2000);
    await appt(S, dani, "2026-12-06", 10000); // concluído, mas sem parte
    await actions.addAdjustment(eva, 5000, "Bônus");
    await actions.addAdjustment(eva, -5000, "Desconto");
    at("2026-12-16");
    const p = await preview(S);
    // Eva (ajustes que se anulam) fica fora; Dani teve atendimento recebido, mesmo sem parte
    expect(p.lines.map((l) => l.name).sort()).toEqual(["Bia", "Dani"]);
    expect(p.lines.find((l) => l.name === "Bia")).toMatchObject({ appointments: 0, receivedCents: 2000, shareCents: 800, totalCents: 800 });
    // os ajustes que se anulam seguem pendentes, sem dono
    expect(await admin`select 1 from payroll_adjustments where professional_id = ${eva} and closing_id is null`).toHaveLength(2);
  });

  it("correção negativa, segunda edição só pela diferença e saldo que inverte para 'receber'", async () => {
    const S = await salon();
    await seedClosing(S, "2026-11-16", "2026-11-30");
    const bia = await pro(S, "Bia", { bond: "partner", salon_pct: 60 });
    const a = await appt(S, bia, "2026-12-05", 10000);
    at("2026-12-16");
    expect(await close(bia, "2026-12-01")).toMatchObject({ ok: true });

    at("2026-12-20");
    await ledger(S, a, "payment", 10000); // +R$ 100 → parte dela +R$ 40
    expect((await preview(S)).lines[0]!.adjustments.map((x) => x.amountCents)).toEqual([4000]);
    expect(await close(bia, "2026-12-16", true)).toMatchObject({ ok: true });

    await ledger(S, a, "payment", 5000); // segunda edição: +R$ 50 → só +R$ 20 novos
    let p = await preview(S);
    expect(p.period.start).toBe("2027-01-01");
    expect(p.lines.map((l) => l.adjustments.map((x) => x.amountCents))).toEqual([[2000]]);

    await ledger(S, a, "refund", 20000); // devolveu R$ 200: parte dela cai a R$ 20; já recebeu +R$ 40 de correção
    p = await preview(S);
    expect(p.lines).toHaveLength(1);
    expect(p.lines[0]).toMatchObject({ adjustCents: -6000, totalCents: 6000, direction: "receive" });
    expect(p.lines[0]!.adjustments[0]).toMatchObject({ reason: "Correção de 1 a 15 dez", source: "correction" });
    expect(p.totalPayCents).toBe(0);
  });

  it("correção de funcionária; e a troca de vínculo depois do fechamento também corrige (v1 sem histórico)", async () => {
    const S = await salon();
    await seedClosing(S, "2026-11-16", "2026-11-30");
    const carla = await pro(S, "Carla", { bond: "employee", commission_pct: 50 });
    const a = await appt(S, carla, "2026-12-05", 10000);
    at("2026-12-16");
    expect(await close(carla, "2026-12-01")).toMatchObject({ ok: true });
    await ledger(S, a, "payment", 10000);
    expect((await preview(S)).lines[0]).toMatchObject({ adjustCents: 5000, direction: "pay" });
    // 50% → 60%: o mesmo período passa a valer 60% do recebido (R$ 200 → R$ 120), diferença de R$ 70 sobre os R$ 50 gravados
    await admin`update professionals set commission_pct = 60 where id = ${carla}`;
    expect((await preview(S)).lines[0]).toMatchObject({ adjustCents: 7000 });
  });

  it("correção de aluguel: aluguel cobrado e depois o atendimento some, ela tem a receber de volta", async () => {
    const S = await salon();
    await seedClosing(S, "2026-12-01", "2026-12-15");
    const lu = await pro(S, "Lu", { bond: "rent", rent_cents: 90000, rent_period: "month" });
    const a = await appt(S, lu, "2026-12-03", 5000);
    at("2026-12-20");
    expect((await preview(S)).lines[0]).toMatchObject({ rentCents: 90000, direction: "receive" });
    expect(await close(lu, "2026-12-16", true)).toMatchObject({ ok: true });

    await admin`update appointments set status = 'cancelled' where id = ${a}`; // não trabalhou em dezembro
    const p = await preview(S);
    expect(p.lines).toHaveLength(1);
    expect(p.lines[0]).toMatchObject({ rentCents: 0, adjustCents: 90000, totalCents: 90000, direction: "pay" });
    expect(p.lines[0]!.adjustments[0]!.reason).toBe("Correção de 16 a 31 dez");
  });

  it("correção só olha fechamentos dos últimos 90 dias", async () => {
    const S = await salon();
    const bia = await pro(S, "Bia", { bond: "partner", salon_pct: 60 });
    await seedClosing(S, "2026-08-01", "2026-08-15"); // fora da janela
    await seedClosing(S, "2026-10-01", "2026-10-15"); // dentro
    await appt(S, bia, "2026-08-05", 10000);
    await appt(S, bia, "2026-10-05", 10000);
    at("2026-12-20");
    const p = await preview(S);
    expect(p.period.start).toBe("2026-10-16");
    expect(p.lines.flatMap((l) => l.adjustments.map((x) => x.reason))).toEqual(["Correção de 1 a 15 out"]);
  });

  it("listClosings da profissional filtra antes do limite", async () => {
    const S = await salon();
    const bia = await pro(S, "Bia", { bond: "partner", salon_pct: 60 });
    const velho = await seedClosing(S, "2026-11-16", "2026-11-30");
    await seedClosing(S, "2026-12-01", "2026-12-15"); // o mais novo, sem linha dela
    await admin`insert into payroll_lines (tenant_id, closing_id, professional_id, bond, appointments, received_cents, share_cents, rent_cents, adjust_cents, total_cents, direction, detail)
      values (${S.t}, ${velho}, ${bia}, 'partner', 0, 0, 100, 0, 0, 100, 'pay', '{}'::jsonb)`;
    const mine = await dbm.withTenant(S.t, (tx) => q.listClosings(tx, { professionalId: bia }, 1));
    expect(mine.map((c) => c.id)).toEqual([velho]);
  });
});
