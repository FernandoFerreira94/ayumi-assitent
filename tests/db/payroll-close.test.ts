// @vitest-environment node
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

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
 * Fechar o período da equipe (Task 4): cálculo, ajustes, retrato imutável, fechamento duplo e correção única.
 * Salão quinzenal; o relógio é fixo só no `Date` (o banco segue o dele).
 */
d("fechamento: calcular, ajustar e fechar (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, X: string, svc: string, cli: string, bia: string, carla: string, lu: string;
  let actions: typeof import("@/features/payroll/actions");
  let q: typeof import("@/features/payroll/queries");
  let dbm: typeof import("@/db/client");
  const sfx = Date.now();

  const at = (date: string) => vi.setSystemTime(new Date(`${date}T15:00:00-03:00`));
  const asOwner = () => (me = { userId: "dona", tenantId: T, role: "owner", professionalId: null });
  const preview = async () => (await q.previewClosing({ ...me, tenantId: T }))!;
  const line = (p: Awaited<ReturnType<typeof preview>>, id: string) => p.lines.find((l) => l.professionalId === id);
  const close = (professionalId: string, periodStart: string, early?: boolean) => actions.closePeriod({ professionalId, periodStart, early });

  const appt = async (prof: string, day: string, paid: number) => {
    const [{ id }] =
      await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${T}, ${cli}, ${svc}, ${prof}, ${day + "T10:00:00-03:00"}::timestamptz, ${day + "T11:00:00-03:00"}::timestamptz, ${paid}, 'done') returning id`;
    await pay(id, paid);
    return id as string;
  };
  const pay = (appointmentId: string, cents: number) =>
    admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions, payee)
      select ${T}, ${cli}, a.id, 'payment', ${cents}, 0, case p.bond when 'rent' then 'professional' else 'salon' end
      from appointments a join professionals p on p.id = a.professional_id where a.id = ${appointmentId}`;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    actions = await import("@/features/payroll/actions");
    q = await import("@/features/payroll/queries");
    dbm = await import("@/db/client");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Fecha " + sfx}) returning id`;
    [{ id: X }] = await admin`insert into tenants (name) values (${"Outro Fecha " + sfx}) returning id`;
    await admin`insert into tenant_features (tenant_id, commission_enabled, payroll_period) values (${T}, true, 'semimonthly')`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cli',${"+5511" + String(sfx).slice(-9)}) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position, bond, salon_pct, terms_saved_at)
      values (${T},'Bia',0,'partner',60, now()) returning id`;
    [{ id: carla }] = await admin`insert into professionals (tenant_id, display_name, position, bond, commission_pct, salary_cents, terms_saved_at)
      values (${T},'Carla',1,'employee',50,180000, now()) returning id`;
    [{ id: lu }] = await admin`insert into professionals (tenant_id, display_name, position, bond, rent_cents, rent_period, terms_saved_at)
      values (${T},'Lu',2,'rent',90000,'month', now()) returning id`;
    // Bia recebeu 3560,00 (parte dela 40% = 1424,00); Carla 3434,00 (50% = 1717,00); Lu trabalhou em 03/12
    for (const [p, day, cents] of [
      [bia, "2026-12-02", 100000],
      [bia, "2026-12-05", 156000],
      [bia, "2026-12-09", 100000],
      [carla, "2026-12-02", 200000],
      [carla, "2026-12-04", 100000],
      [carla, "2026-12-11", 43400],
      [lu, "2026-12-03", 5000],
    ] as const)
      await appt(p, day, cents);
    // Último período já fechado: 16 a 30 nov (o de 1 a 15 dez é o próximo)
    await admin`insert into payroll_closings (tenant_id, period_start, period_end, closed_by) values (${T}, '2026-11-16', '2026-11-30', 'seed')`;
  });
  afterEach(() => asOwner());
  afterAll(async () => {
    vi.useRealTimers();
    await admin`delete from tenants where id in (${T}, ${X})`;
    await admin.end();
  });

  it("prévia de 1 a 15 dez: parceira e funcionária com vale; aluguel fica para o fim do mês", async () => {
    at("2026-12-16");
    asOwner();
    expect(await actions.addAdjustment(carla, -10000, "Vale")).toMatchObject({ ok: true });
    const p = await preview();
    expect(p.period).toEqual({ start: "2026-12-01", end: "2026-12-15" });
    expect(p.closable).toBe(true);
    expect(line(p, bia)).toMatchObject({ shareCents: 142400, totalCents: 142400, direction: "pay", appointments: 3 });
    expect(line(p, carla)).toMatchObject({
      shareCents: 171700,
      adjustCents: -10000,
      totalCents: 161700,
      direction: "pay",
      salaryCents: 180000,
    });
    expect(line(p, carla)!.adjustments).toEqual([
      expect.objectContaining({ amountCents: -10000, reason: "Vale", source: "manual" }),
    ]);
    // a quinzena da Lu está vazia e já terminou: a prévia dela pula para a seguinte, onde o aluguel é cobrado
    expect(line(p, lu)).toMatchObject({ direction: "receive", totalCents: 90000 });
    expect(p.totalPayCents).toBe(304100);
    expect(line(p, bia)!.detail).toEqual({
      services: [{ name: "Corte", count: 3 }],
      days: [
        { date: "2026-12-02", count: 1 },
        { date: "2026-12-05", count: 1 },
        { date: "2026-12-09", count: 1 },
      ],
    });
  });

  it("ajuste avulso: validação, remoção só dos pendentes e nada de outro salão", async () => {
    expect(await actions.addAdjustment(bia, 0, "x")).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await actions.addAdjustment(bia, 500, "  ")).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await actions.addAdjustment(bia, 500, "x".repeat(81))).toMatchObject({ ok: false, code: "VALIDATION" });
    const [{ id: alheia }] = await admin`insert into professionals (tenant_id, display_name, position) values (${X},'Alheia',0) returning id`;
    expect(await actions.addAdjustment(alheia, 500, "Bônus")).toMatchObject({ ok: false, code: "NOT_FOUND" });
    const added = await actions.addAdjustment(bia, 5000, "Bônus");
    expect(added.ok && (await preview()).lines.find((l) => l.professionalId === bia)?.totalCents).toBe(147400);
    if (added.ok) expect(await actions.removeAdjustment(added.data.id)).toMatchObject({ ok: true });
    expect(await actions.removeAdjustment(crypto.randomUUID())).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(line(await preview(), bia)!.totalCents).toBe(142400);
  });

  it("gerente e profissional: FORBIDDEN em tudo", async () => {
    for (const role of ["admin", "professional"] as const) {
      me = { userId: "u", tenantId: T, role, professionalId: role === "professional" ? bia : null };
      await expect(q.previewClosing({ ...me, tenantId: T })).rejects.toThrow("FORBIDDEN");
      expect(await close(bia, "2026-12-01", true)).toMatchObject({ ok: false, code: "FORBIDDEN" });
      expect(await actions.addAdjustment(bia, 100, "x")).toMatchObject({ ok: false, code: "FORBIDDEN" });
      expect(await actions.removeAdjustment(crypto.randomUUID())).toMatchObject({ ok: false, code: "FORBIDDEN" });
    }
  });

  it("antes do fim só fecha com early; sem early é NOT_YET e nada é gravado", async () => {
    at("2026-12-10");
    const p = await preview();
    expect(p.closable).toBe(false);
    expect(await close(bia, "2026-12-01")).toMatchObject({ ok: false, code: "NOT_YET" });
    expect(await admin`select 1 from payroll_closings where tenant_id = ${T} and period_start = '2026-12-01'`).toHaveLength(0);
  });

  /** Fechamento da Bia e da Carla em 1 a 15 dez (um por profissional). */
  let first: string, carlaFirst: string;
  it("fechar duas vezes ao mesmo tempo: uma linha de fechamento, uma resposta ALREADY_CLOSED", async () => {
    at("2026-12-16");
    const results = await Promise.all([close(bia, "2026-12-01"), close(bia, "2026-12-01")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([expect.objectContaining({ code: "ALREADY_CLOSED" })]);
    // Carla tem linha; a quinzena vazia da Lu não é oferecida (é gravada junto quando fechar a seguinte)
    expect(await close(carla, "2026-12-01")).toMatchObject({ ok: true });
    expect(await close(lu, "2026-12-01")).toMatchObject({ ok: false, code: "ALREADY_CLOSED" });
    const rows = await admin`select id, professional_id, status, period_end::text as e from payroll_closings where tenant_id = ${T} and period_start = '2026-12-01'`;
    expect(rows).toHaveLength(2);
    for (const r of rows) expect(r).toMatchObject({ status: "open", e: "2026-12-15" });
    first = rows.find((r) => r.professional_id === bia)!.id;
    carlaFirst = rows.find((r) => r.professional_id === carla)!.id;
    const lines = await admin`select professional_id, total_cents, direction, status, adjust_cents from payroll_lines where closing_id in ${admin(rows.map((r) => r.id as string))}`;
    expect(lines).toHaveLength(2);
    expect(lines.find((l) => l.professional_id === carla)).toMatchObject({ total_cents: 161700, adjust_cents: -10000, status: "due" });
    // o vale ficou ligado ao fechamento dela e não volta na próxima prévia
    expect(await admin`select 1 from payroll_adjustments where tenant_id = ${T} and closing_id = ${carlaFirst} and source = 'manual'`).toHaveLength(1);
  });

  it("fechar de novo: tela velha (início antigo) é ALREADY_CLOSED nas duas vezes; o próximo período ainda não terminou", async () => {
    expect(await close(bia, "2026-12-01")).toMatchObject({ ok: false, code: "ALREADY_CLOSED" });
    expect(await close(bia, "2026-12-01", true)).toMatchObject({ ok: false, code: "ALREADY_CLOSED" });
    expect(await close(bia, "2026-12-16")).toMatchObject({ ok: false, code: "NOT_YET" });
    // ajuste que já entrou em fechamento não se remove
    const [{ id }] = await admin`select id from payroll_adjustments where tenant_id = ${T} and closing_id = ${carlaFirst}`;
    expect(await actions.removeAdjustment(id)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("prévia de 16 a 31 dez: o aluguel mensal da Lu aparece uma vez, a receber", async () => {
    const p = await preview();
    expect(p.period).toEqual({ start: "2026-12-16", end: "2026-12-31" });
    expect(p.closable).toBe(false);
    expect(p.lines).toHaveLength(1);
    expect(line(p, lu)).toMatchObject({ rentCents: 90000, totalCents: 90000, direction: "receive", bond: "rent" });
    expect(p.totalPayCents).toBe(0);
  });

  it("leitura: dona vê tudo, profissional só a linha dela, gerente e outro salão nada", async () => {
    const ownerScope = q.closingScope({ role: "owner", professionalId: null });
    const owner = await dbm.withTenant(T, (tx) => q.getClosing(tx, first, ownerScope));
    expect(owner!.lines.map((l) => l.name)).toEqual(["Bia"]);
    expect(owner!.period).toEqual({ start: "2026-12-01", end: "2026-12-15" });
    const ownerCarla = await dbm.withTenant(T, (tx) => q.getClosing(tx, carlaFirst, ownerScope));
    expect(ownerCarla!.lines.map((l) => l.name)).toEqual(["Carla"]);

    const asBia = q.closingScope({ role: "professional", professionalId: bia });
    const mine = await dbm.withTenant(T, (tx) => q.getClosing(tx, first, asBia));
    expect(mine!.lines.map((l) => l.name)).toEqual(["Bia"]);
    expect(mine!.lines[0]!.adjustments).toEqual([]);
    // o fechamento da Carla não existe para a Bia
    expect(await dbm.withTenant(T, (tx) => q.getClosing(tx, carlaFirst, asBia))).toBeNull();
    const carlaOwn = await dbm.withTenant(T, (tx) => q.getClosing(tx, carlaFirst, q.closingScope({ role: "professional", professionalId: carla })));
    expect(carlaOwn!.lines[0]!.adjustments).toEqual([expect.objectContaining({ amountCents: -10000, reason: "Vale" })]);
    // profissional sem linha no fechamento: 404 (null), sem dizer que existe
    const luScope = q.closingScope({ role: "professional", professionalId: lu });
    expect(await dbm.withTenant(T, (tx) => q.getClosing(tx, first, luScope))).toBeNull();

    expect(q.closingScope({ role: "admin", professionalId: null })).toBeNull();
    expect(await dbm.withTenant(T, (tx) => q.getClosing(tx, first, null))).toBeNull();
    expect(await dbm.withTenant(T, (tx) => q.listClosings(tx, null))).toEqual([]);
    expect(await dbm.withTenant(X, (tx) => q.getClosing(tx, first, {}))).toBeNull();
    expect(await dbm.withTenant(T, (tx) => q.getClosing(tx, "nao-e-id", {}))).toBeNull();
    // 36 caracteres que passam pelo regex frouxo mas não são uuid: null, não 22P02
    for (const bad of ["-".repeat(36), "a".repeat(36)]) expect(await dbm.withTenant(T, (tx) => q.getClosing(tx, bad, {}))).toBeNull();

    const listed = await dbm.withTenant(T, (tx) => q.listClosings(tx, asBia));
    expect(listed.map((c) => c.id)).toEqual([first]);
    expect(listed[0]!.lines).toHaveLength(1);
    // a dona vê um fechamento por profissional e o antigo do salão inteiro
    expect((await dbm.withTenant(T, (tx) => q.listClosings(tx, {}))).map((c) => c.period.start)).toEqual([
      "2026-12-01",
      "2026-12-01",
      "2026-11-16",
    ]);
  });

  it("atendimento corrigido depois do fechamento vira UM ajuste no próximo; o fechamento antigo não muda", async () => {
    at("2026-12-20");
    // +R$ 100,00 recebidos num atendimento da Bia de 5 dez (parte dela 40% = +R$ 40,00)
    const [{ id: old }] = await admin`select id from appointments where professional_id = ${bia} and starts_at::date = '2026-12-05'`;
    await pay(old, 10000);

    const p = await preview();
    expect(p.period.start).toBe("2026-12-16");
    expect(line(p, bia)).toMatchObject({ adjustCents: 4000, totalCents: 4000, direction: "pay", shareCents: 0 });
    expect(line(p, bia)!.adjustments).toEqual([
      { id: null, amountCents: 4000, reason: "Correção de 1 a 15 dez", source: "correction", originClosingId: first },
    ]);
    expect((await preview()).lines.find((l) => l.professionalId === bia)!.adjustments).toHaveLength(1);
    // retrato antigo intacto
    expect((await admin`select share_cents, total_cents from payroll_lines where closing_id = ${first} and professional_id = ${bia}`)[0]).toEqual({
      share_cents: 142400,
      total_cents: 142400,
    });

    for (const p of [bia, carla, lu]) expect(await close(p, "2026-12-16", true)).toMatchObject({ ok: true });
    const corr = await admin`select amount_cents, closing_id, origin_closing_id from payroll_adjustments where tenant_id = ${T} and source = 'correction'`;
    expect(corr).toHaveLength(1);
    expect(corr[0]).toMatchObject({ amount_cents: 4000, origin_closing_id: first });

    // próximo período (1 a 15 jan) e nova prévia: a correção não repete
    const nextBia = await dbm.withTenant(T, (tx) => q.draftOpenPeriodFor(tx, bia, null, "2026-12-20"));
    expect(nextBia!.period).toEqual({ start: "2027-01-01", end: "2027-01-15" });
    const next = await preview();
    expect(next.lines.flatMap((l) => l.adjustments)).toEqual([]);
    expect(await admin`select 1 from payroll_adjustments where tenant_id = ${T} and source = 'correction'`).toHaveLength(1);
  });

  it("comissão desligada: sem prévia e sem fechar", async () => {
    await admin`update tenant_features set commission_enabled = false where tenant_id = ${T}`;
    expect(await q.previewClosing({ ...me, tenantId: T })).toBeNull();
    expect(await close(bia, "2027-01-01", true)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });
});
