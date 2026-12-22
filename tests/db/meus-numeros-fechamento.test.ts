// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/**
 * Meus números da profissional segue o período de fechamento (comissão ligada) e `?fechamento=<id>` abre qualquer
 * fechamento DELA, nunca o de outra profissional nem o de outro salão.
 */
d("Meus números e o período de fechamento (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, X: string, svc: string, dona: string, bia: string, lu: string, carla: string, xPro: string;
  let load: typeof import("@/features/management/load");
  const sfx = Date.now();
  const TODAY = "2026-12-20";
  const NOW = new Date(`${TODAY}T12:00:00-03:00`);
  const range = (from: string, to: string): [Date, Date] => [new Date(`${from}T00:00:00-03:00`), new Date(`${to}T00:00:00-03:00`)];
  const MIN = (over: object = {}) => ({ byClosing: true, ...over });
  const OPEN = range("2026-12-16", "2027-01-01");
  const LAST = range("2026-12-01", "2026-12-16");
  const BEFORE = range("2026-11-16", "2026-12-01");

  const me = (professionalId: string, tenantId = T) => ({ tenantId, role: "professional" as const, professionalId });
  const setCommission = (on: boolean) =>
    admin`insert into tenant_features (tenant_id, commission_enabled, payroll_period) values (${T}, ${on}, 'semimonthly')
      on conflict (tenant_id) do update set commission_enabled = ${on}, payroll_period = 'semimonthly'`;
  const closing = async (tenant: string, start: string, end: string) =>
    (await admin`insert into payroll_closings (tenant_id, period_start, period_end, closed_by) values (${tenant}, ${start}, ${end}, 'dona') returning id`)[0]!
      .id as string;
  const lineOf = async (tenant: string, closingId: string, pro: string, total = 5000) =>
    (
      await admin`insert into payroll_lines (tenant_id, closing_id, professional_id, bond, appointments, received_cents, share_cents, rent_cents, adjust_cents, total_cents, direction, detail)
        values (${tenant}, ${closingId}, ${pro}, 'partner', 2, 20000, ${total}, 0, 0, ${total}, 'pay', '{}'::jsonb) returning id`
    )[0]!.id as string;
  const clearClosings = () => admin`delete from payroll_closings where tenant_id in (${T}, ${X})`;
  const appt = async (pro: string, at: string, cli: string) => {
    const [{ id }] =
      await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${T}, ${cli}, ${svc}, ${pro}, ${at}::timestamptz, ${at}::timestamptz + interval '1 hour', 10000, 'done') returning id`;
    await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions)
      values (${T}, ${cli}, ${id}, 'payment', 10000, 0)`;
  };

  beforeAll(async () => {
    load = await import("@/features/management/load");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão MN " + sfx}) returning id`;
    [{ id: X }] = await admin`insert into tenants (name) values (${"Outro MN " + sfx}) returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    [{ id: dona }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Dona',0) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position, bond, salon_pct) values (${T},'Bia',1,'partner',60) returning id`;
    [{ id: lu }] = await admin`insert into professionals (tenant_id, display_name, position, bond, rent_cents, rent_period) values (${T},'Lu',2,'rent',30000,'month') returning id`;
    [{ id: carla }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Carla',3) returning id`;
    [{ id: xPro }] = await admin`insert into professionals (tenant_id, display_name, position) values (${X},'Xena',0) returning id`;
    const [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente',${"+55119" + String(sfx).slice(-8)}) returning id`;
    await setCommission(true);
    // Bia: 2 atendimentos pagos em 1 a 15 dez (parte dela = 40% de 100 cada = R$ 80) e 1 em 16 a 31 dez (R$ 40)
    await appt(bia, "2026-12-03T10:00:00-03:00", cli);
    await appt(bia, "2026-12-04T10:00:00-03:00", cli);
    await appt(bia, "2026-12-18T10:00:00-03:00", cli);
    // Lu (aluguel mensal): um dia em cada quinzena
    await appt(lu, "2026-12-03T11:00:00-03:00", cli);
    await appt(lu, "2026-12-18T11:00:00-03:00", cli);
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${X})`;
    await admin.end();
  });

  it("períodos: sem fechamento só o em aberto; com dois, o último e o anterior a ele", async () => {
    // Sem fechamento, o em aberto é o da primeira atividade dela (3 dez)
    expect(await load.loadMyPayrollPeriods(me(bia), TODAY)).toEqual({
      open: { start: "2026-12-01", end: "2026-12-15" },
      last: null,
      beforeLast: null,
    });
    await closing(T, "2026-11-16", "2026-11-30");
    await closing(T, "2026-12-01", "2026-12-15");
    try {
      expect(await load.loadMyPayrollPeriods(me(bia), TODAY)).toEqual({
        open: { start: "2026-12-16", end: "2026-12-31" },
        last: { start: "2026-12-01", end: "2026-12-15" },
        beforeLast: { start: "2026-11-16", end: "2026-11-30" },
      });
    } finally {
      await clearClosings();
    }
  });

  it("períodos: comissão desligada, sem agenda própria ou outro salão = null (Meus números fica por mês)", async () => {
    await setCommission(false);
    try {
      expect(await load.loadMyPayrollPeriods(me(bia), TODAY)).toBeNull();
    } finally {
      await setCommission(true);
    }
    expect(await load.loadMyPayrollPeriods({ tenantId: T, role: "professional", professionalId: null }, TODAY)).toBeNull();
    expect(await load.loadMyPayrollPeriods({ tenantId: T, role: "admin", professionalId: null }, TODAY)).toBeNull();
    expect(await load.loadMyPayrollPeriods(me(bia, X), TODAY)).toBeNull();
  });

  it("com o fechamento: a parte dela no período em aberto e o anterior para a variação", async () => {
    const cur = await load.loadMyNumbers(me(bia), OPEN, LAST, "16 a 31 dez", NOW, MIN());
    expect(cur).toMatchObject({
      period: { from: "2026-12-16", to: "2027-01-01", label: "16 a 31 dez" },
      shareCents: 4000,
      prevShareCents: 8000,
      appointments: 1,
    });
    const last = await load.loadMyNumbers(me(bia), LAST, BEFORE, "1 a 15 dez", NOW, MIN());
    expect(last).toMatchObject({ shareCents: 8000, prevShareCents: 0, appointments: 2 });
  });

  it("aluguel mensal: cobrado só no período em que o mês termina (igual ao fechamento), não nas duas quinzenas", async () => {
    const open = await load.loadMyNumbers(me(lu), OPEN, LAST, "16 a 31 dez", NOW, MIN());
    const last = await load.loadMyNumbers(me(lu), LAST, BEFORE, "1 a 15 dez", NOW, MIN());
    expect([open.rentCents, last.rentCents]).toEqual([30000, 0]);
    // sem o fechamento (mês, como no 2A) a conta segue a de antes: o mês inteiro
    const month = await load.loadMyNumbers(me(lu), range("2026-12-01", "2027-01-01"), range("2026-11-01", "2026-12-01"), "dezembro", NOW);
    expect(month.rentCents).toBe(30000);
    const monthHalf = await load.loadMyNumbers(me(lu), LAST, BEFORE, "1 a 15 dez", NOW);
    expect(monthHalf.rentCents).toBe(30000);
  });

  it("comissão desligada: mês, nada de dinheiro, mesmo pedindo por fechamento", async () => {
    await setCommission(false);
    try {
      const mine = await load.loadMyNumbers(me(bia), range("2026-12-01", "2027-01-01"), range("2026-11-01", "2026-12-01"), "dezembro", NOW, MIN());
      expect(mine).toMatchObject({ showMoney: false, shareCents: null, rentCents: null, closings: null, openedClosing: null });
    } finally {
      await setCommission(true);
    }
  });

  describe("?fechamento=<id>", () => {
    const mineWith = (pro: string, closingId: string | null, tenant = T) =>
      load.loadMyNumbers(me(pro, tenant), OPEN, LAST, "16 a 31 dez", NOW, MIN({ closingId }));

    it("abre um fechamento antigo (fora dos 12 da lista), só com a linha dela; a lista segue com 12", async () => {
      const old = await closing(T, "2025-01-01", "2025-01-15");
      await lineOf(T, old, bia);
      await lineOf(T, old, carla, 7777);
      for (let i = 0; i < 13; i++) {
        const day = String(i + 1).padStart(2, "0");
        await lineOf(T, await closing(T, `2026-02-${day}`, `2026-02-${day}`), bia);
      }
      try {
        const mine = await mineWith(bia, old);
        expect(mine.closings).toHaveLength(12);
        expect(mine.closings!.map((c) => c.id)).not.toContain(old);
        expect(mine.openedClosing).toMatchObject({ id: old, period: { start: "2025-01-01", end: "2025-01-15" } });
        expect(mine.openedClosing!.lines.map((l) => l.professionalId)).toEqual([bia]);
        // um da lista não precisa vir de novo
        expect((await mineWith(bia, mine.closings![0]!.id)).openedClosing).toBeNull();
        // sem id, nada abre
        expect((await mineWith(bia, null)).openedClosing).toBeNull();
      } finally {
        await clearClosings();
      }
    });

    it("escopo: fechamento só da Carla, id de linha, id de outro salão, lixo e comissão desligada = nada abre", async () => {
      const mine = await closing(T, "2026-11-16", "2026-11-30");
      const biaLine = await lineOf(T, mine, bia);
      const hers = await closing(T, "2026-12-01", "2026-12-15");
      await lineOf(T, hers, carla, 7777);
      const foreign = await closing(X, "2026-12-01", "2026-12-15");
      await lineOf(X, foreign, xPro, 6666);
      try {
        // o dela que já está na lista aparece nela (não precisa vir de novo)
        const own = await mineWith(bia, mine);
        expect(own.closings!.map((c) => c.id)).toEqual([mine]);
        // fechamento em que só a Carla tem linha: a Bia não vê nem que existe
        expect((await mineWith(bia, hers)).openedClosing).toBeNull();
        expect((await mineWith(bia, biaLine)).openedClosing).toBeNull();
        expect((await mineWith(bia, foreign)).openedClosing).toBeNull();
        for (const junk of ["", "x", "' or 1=1 --", "00000000-0000-0000-0000-000000000000"])
          expect((await mineWith(bia, junk)).openedClosing).toBeNull();
        // e a Carla não abre o da Bia
        expect((await mineWith(carla, mine)).openedClosing).toBeNull();
        await setCommission(false);
        expect((await mineWith(bia, mine)).openedClosing).toBeNull();
      } finally {
        await setCommission(true);
        await clearClosings();
      }
    });
  });
});
