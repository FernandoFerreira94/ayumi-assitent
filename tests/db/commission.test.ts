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

/**
 * Comissão pelo valor recebido (§6.2): concluído conta o pago (`paidCentsOf`: desconto e sessão de pacote já
 * reduzem); falta conta o sinal que ficou para o salão; cancelado e fora do período não entram.
 */
d("comissão do período (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, cli: string, ana: string, bia: string, carla: string;
  const sfx = Date.now();
  let db: typeof import("@/db/client");
  let commission: typeof import("@/features/team/commission");
  let saveTerms: typeof import("@/features/team/actions").saveTerms;
  const NOV: [Date, Date] = [new Date("2026-11-01T00:00:00-03:00"), new Date("2026-12-01T00:00:00-03:00")];

  const appt = async (prof: string, at: string, status: string, price: number) => {
    const [{ id }] =
      await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${T}, ${cli}, ${svc}, ${prof}, ${at}::timestamptz, ${at}::timestamptz + interval '1 hour', ${price}, ${status}) returning id`;
    return id as string;
  };
  const ledger = (appointmentId: string, kind: string, cents: number) =>
    admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions)
      values (${T}, ${cli}, ${appointmentId}, ${kind}, ${cents}, ${kind.startsWith("session") ? 1 : 0})`;

  beforeAll(async () => {
    db = await import("@/db/client");
    commission = await import("@/features/team/commission");
    ({ saveTerms } = await import("@/features/team/actions"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Comissão " + sfx}) returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cli',${"+5511" + String(sfx).slice(-9)}) returning id`;
    [{ id: ana }] = await admin`insert into professionals (tenant_id, display_name, position, bond, commission_pct, salary_cents)
      values (${T},'Ana',0,'employee',40,150000) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position, bond, salon_pct)
      values (${T},'Bia',1,'partner',30) returning id`;
    [{ id: carla }] = await admin`insert into professionals (tenant_id, display_name, position, bond, rent_cents, rent_period)
      values (${T},'Carla',2,'rent',5000,'day') returning id`;

    // Ana: concluído pago 10000; concluído com desconto pago 8000; sessão de pacote (valor da sessão 6000)
    await ledger(await appt(ana, "2026-11-03T10:00:00-03:00", "done", 10000), "payment", 10000);
    await ledger(await appt(ana, "2026-11-04T10:00:00-03:00", "done", 8000), "payment", 8000);
    await ledger(await appt(ana, "2026-11-05T10:00:00-03:00", "done", 6000), "session_reserve", 6000);
    // Ana: falta com sinal de 2000 retido (pagou 2000, que virou "ficou para o salão")
    const falta = await appt(ana, "2026-11-06T10:00:00-03:00", "no_show", 10000);
    await ledger(falta, "payment", 2000);
    await ledger(falta, "retained", 2000);
    // Ana: cancelado não entra; dezembro está fora do período
    await appt(ana, "2026-11-07T10:00:00-03:00", "cancelled", 10000);
    await ledger(await appt(ana, "2026-12-01T10:00:00-03:00", "done", 10000), "payment", 10000);
    // Bia: concluído pago 10000
    await ledger(await appt(bia, "2026-11-10T10:00:00-03:00", "done", 10000), "payment", 10000);
    // Carla (aluguel por dia): dois atendimentos no mesmo dia e um em outro = 2 dias
    await ledger(await appt(carla, "2026-11-11T09:00:00-03:00", "done", 5000), "payment", 5000);
    await ledger(await appt(carla, "2026-11-11T11:00:00-03:00", "done", 5000), "payment", 5000);
    // 23h30 de 12/11 em Brasília (02h30 UTC do dia 13): conta como dia 12
    await ledger(await appt(carla, "2026-11-12T23:30:00-03:00", "done", 1000), "payment", 1000);
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  const rows = () => db.withTenant(T, (tx) => commission.commissionsInRange(tx, NOV));

  it("recebido = pago dos concluídos + retido das faltas; cancelado e fora do período não entram", async () => {
    const a = (await rows()).find((r) => r.professionalId === ana)!;
    expect(a).toMatchObject({ name: "Ana", bond: "employee", services: 3, receivedCents: 26000, salaryCents: 150000 });
    expect(a.professionalCents).toBe(10400);
    expect(a.salonCents).toBe(15600);
    expect(a.rentCents).toBe(0);
    expect(a).toMatchObject({ direction: "pay_professional", balanceCents: 10400 });
  });

  it("parceira: salão com 30%, o resto a pagar a ela", async () => {
    const b = (await rows()).find((r) => r.professionalId === bia)!;
    expect(b).toMatchObject({ bond: "partner", services: 1, receivedCents: 10000, professionalCents: 7000, salonCents: 3000 });
    expect(b).toMatchObject({ direction: "pay_professional", balanceCents: 7000 });
  });

  it("aluguel por dia: dias no fuso do salão; o aluguel desconta do que o salão segura", async () => {
    const c = (await rows()).find((r) => r.professionalId === carla)!;
    expect(c).toMatchObject({ bond: "rent", services: 3, receivedCents: 11000, professionalCents: 11000, salonCents: 0 });
    expect(c.rentCents).toBe(10000);
    expect(c.workedDays).toBe(2);
    expect(c).toMatchObject({ direction: "pay_professional", balanceCents: 1000 });
  });

  it("aluguel: só dia com atendimento concluído conta; falta não é dia trabalhado", async () => {
    const DEZ: [Date, Date] = [new Date("2026-12-01T00:00:00-03:00"), new Date("2027-01-01T00:00:00-03:00")];
    await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${T}, ${cli}, ${svc}, ${carla}, '2026-12-02T10:00:00-03:00', '2026-12-02T11:00:00-03:00', 5000, 'no_show')`;
    const soFalta = (await db.withTenant(T, (tx) => commission.commissionsInRange(tx, DEZ, carla)))[0]!;
    expect(soFalta).toMatchObject({ receivedCents: 0, rentCents: 0, balanceCents: 0, workedDays: 0 });
    // concluído sem nada recebido: o aluguel do dia fica a receber da profissional
    await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${T}, ${cli}, ${svc}, ${carla}, '2026-12-03T10:00:00-03:00', '2026-12-03T11:00:00-03:00', 5000, 'done')`;
    const c = (await db.withTenant(T, (tx) => commission.commissionsInRange(tx, DEZ, carla)))[0]!;
    expect(c).toMatchObject({ receivedCents: 0, rentCents: 5000, balanceCents: -5000, direction: "receive_from_professional" });
    expect(c.workedDays).toBe(1);
  });

  it("aluguel: o salão só segura o que entrou na conta dele (payee salon)", async () => {
    const [{ id: fe }] = await admin`insert into professionals (tenant_id, display_name, position, bond, rent_cents, rent_period)
      values (${T},'Fê',5,'rent',15000,'month') returning id`;
    const a1 = await appt(fe, "2026-11-16T10:00:00-03:00", "done", 8000);
    const a2 = await appt(fe, "2026-11-17T10:00:00-03:00", "done", 12000);
    await ledger(a1, "payment", 8000);
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions, payee)
      values (${T}, ${cli}, ${a2}, 'payment', 12000, 0, 'professional')`;
    try {
      const r = (await db.withTenant(T, (tx) => commission.commissionsInRange(tx, NOV, fe)))[0]!;
      expect(r).toMatchObject({ receivedCents: 20000, heldCents: 8000, rentCents: 15000, balanceCents: -7000, direction: "receive_from_professional" });
    } finally {
      await admin`delete from client_ledger where appointment_id in (select id from appointments where professional_id = ${fe})`;
      await admin`delete from appointments where professional_id = ${fe}`;
      await admin`delete from professionals where id = ${fe}`;
    }
  });

  it("aluguel por semana: a semana que cruza o mês é cobrada uma vez só (no mês da quinta)", async () => {
    const [{ id: dani }] = await admin`insert into professionals (tenant_id, display_name, position, bond, rent_cents, rent_period)
      values (${T},'Dani',3,'rent',20000,'week') returning id`;
    // seg 30/11 e qua 02/12: mesma semana ISO, quinta 03/12
    await ledger(await appt(dani, "2026-11-30T10:00:00-03:00", "done", 5000), "payment", 5000);
    await ledger(await appt(dani, "2026-12-02T10:00:00-03:00", "done", 5000), "payment", 5000);
    const DEZ: [Date, Date] = [new Date("2026-12-01T00:00:00-03:00"), new Date("2027-01-01T00:00:00-03:00")];
    const nov = (await db.withTenant(T, (tx) => commission.commissionsInRange(tx, NOV, dani)))[0]!;
    const dez = (await db.withTenant(T, (tx) => commission.commissionsInRange(tx, DEZ, dani)))[0]!;
    expect(nov.rentCents + dez.rentCents).toBe(20000);
    expect(dez.rentCents).toBe(20000);
    await admin`delete from client_ledger where appointment_id in (select id from appointments where professional_id = ${dani})`;
    await admin`delete from appointments where professional_id = ${dani}`;
    await admin`delete from professionals where id = ${dani}`;
  });

  it("por mês (YYYY-MM): limites do mês em Brasília; 23h30 do último dia ainda é do mês", async () => {
    const [{ id: eva }] = await admin`insert into professionals (tenant_id, display_name, position, bond, commission_pct)
      values (${T},'Eva',4,'employee',50) returning id`;
    // 30/11 23h30 em Brasília = 01/12 02h30 UTC
    const late = await appt(eva, "2026-11-30T23:30:00-03:00", "done", 4000);
    await ledger(late, "payment", 4000);
    try {
      const nov = (await db.withTenant(T, (tx) => commission.commissionsForMonth(tx, "2026-11", eva)))[0]!;
      const dez = (await db.withTenant(T, (tx) => commission.commissionsForMonth(tx, "2026-12", eva)))[0]!;
      expect(nov.receivedCents).toBe(4000);
      expect(dez.receivedCents).toBe(0);
      // Mesmo resultado que o período em instantes de Brasília
      expect(await db.withTenant(T, (tx) => commission.commissionsForMonth(tx, "2026-11"))).toEqual(
        await db.withTenant(T, (tx) => commission.commissionsInRange(tx, NOV)),
      );
    } finally {
      await admin`delete from client_ledger where appointment_id = ${late}`;
      await admin`delete from appointments where id = ${late}`;
      await admin`delete from professionals where id = ${eva}`;
    }
  });

  it("lista da folha: a profissional da própria dona fica de fora (pedida pelo id, ainda vem)", async () => {
    const { loadCommissions } = await import("@/features/team/commission-server");
    const u = `com-dona-${sfx}`;
    await admin`insert into "user" (id, name, email) values (${u}, 'Dona', ${u + "@x.com"})`;
    // Dona sem profissional ligada: a dela é a padrão do salão (Ana, posição 0)
    await admin`insert into memberships (user_id, tenant_id, role) values (${u}, ${T}, 'owner')`;
    try {
      const list = await loadCommissions(T, "2026-11");
      expect(list.map((r) => r.professionalId)).not.toContain(ana);
      expect(list.map((r) => r.professionalId)).toEqual(expect.arrayContaining([bia, carla]));
      expect((await loadCommissions(T, "2026-11", ana)).map((r) => r.professionalId)).toEqual([ana]);
      // Sem dona ligada a nada (sem membership): ninguém some
      await admin`delete from memberships where user_id = ${u}`;
      expect((await loadCommissions(T, "2026-11")).map((r) => r.professionalId)).toContain(ana);
    } finally {
      await admin`delete from memberships where user_id = ${u}`;
      await admin`delete from "user" where id = ${u}`;
    }
  });

  it("com professionalId, só ela", async () => {
    const only = await db.withTenant(T, (tx) => commission.commissionsInRange(tx, NOV, bia));
    expect(only.map((r) => r.professionalId)).toEqual([bia]);
  });

  it("outro salão não aparece", async () => {
    const [{ id: X }] = await admin`insert into tenants (name) values (${"Outro Comissão " + sfx}) returning id`;
    const other = await db.withTenant(X, (tx) => commission.commissionsInRange(tx, NOV));
    expect(other).toEqual([]);
    await admin`delete from tenants where id = ${X}`;
  });

  it("saveTerms: só a dona; valida e grava o vínculo com a data", async () => {
    const terms = { bond: "partner" as const, commissionPct: null, salaryCents: null, salonPct: 25, rentCents: null, rentPeriod: null, payoutTo: "salon" as const, canOwnOffers: null };
    me = { userId: "g", tenantId: T, role: "admin", professionalId: null };
    expect(await saveTerms(ana, terms)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    me = { userId: "p", tenantId: T, role: "professional", professionalId: ana };
    expect(await saveTerms(ana, terms)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    me = { userId: "d", tenantId: T, role: "owner", professionalId: null };
    expect(await saveTerms(ana, { ...terms, salonPct: null })).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await saveTerms(ana, terms)).toEqual({ ok: true, data: undefined });
    const [p] = await admin`select bond, salon_pct, commission_pct, salary_cents, terms_saved_at from professionals where id = ${ana}`;
    expect(p).toMatchObject({ bond: "partner", salon_pct: "25.00", commission_pct: null, salary_cents: null });
    expect(p!.terms_saved_at).not.toBeNull();
    // Profissional de outro salão: NOT_FOUND (RLS)
    const [{ id: X }] = await admin`insert into tenants (name) values (${"Alheio " + sfx}) returning id`;
    const [{ id: alheia }] = await admin`insert into professionals (tenant_id, display_name) values (${X}, 'Alheia') returning id`;
    expect(await saveTerms(alheia, terms)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    await admin`delete from tenants where id = ${X}`;
  });
});
