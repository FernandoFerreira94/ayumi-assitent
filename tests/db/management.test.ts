// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/**
 * Gestão e Meus números por papel (§7.3, §8): a dona vê R$; a gerente recebe os mesmos números sem nenhum centavo
 * (o cálculo da comissão nem roda); a profissional é recusada na Gestão e vê só o dela em Meus números.
 */
d("Gestão e Meus números por papel (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, T2: string, svc: string, dona: string, bia: string, lu: string, cris: string;
  const sfx = Date.now();
  const ownerUser = `dona-gestao-${sfx}`;
  let load: typeof import("@/features/management/load");
  let commission: typeof import("@/features/team/commission");
  let core: typeof import("@/features/management/core");

  const NOV: [Date, Date] = [new Date("2026-11-01T00:00:00-03:00"), new Date("2026-12-01T00:00:00-03:00")];
  const OCT: [Date, Date] = [new Date("2026-10-01T00:00:00-03:00"), new Date("2026-11-01T00:00:00-03:00")];
  const NOW = new Date("2026-12-04T12:00:00-03:00");

  const client = async (tenant: string, name: string, n: number) =>
    (
      await admin`insert into clients (tenant_id,name,phone_e164) values (${tenant},${name},${"+55119" + String(sfx + n).slice(-8)}) returning id`
    )[0]!.id as string;
  const appt = async (tenant: string, service: string, cli: string, prof: string, at: string, status: string, paid = 0) => {
    const [{ id }] =
      await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${tenant}, ${cli}, ${service}, ${prof}, ${at}::timestamptz, ${at}::timestamptz + interval '1 hour', 10000, ${status}) returning id`;
    if (paid)
      await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions)
        values (${tenant}, ${cli}, ${id}, 'payment', ${paid}, 0)`;
    return id as string;
  };
  const weekdays = async (prof: string) => {
    for (let wd = 1; wd <= 5; wd++)
      await admin`insert into working_hours (tenant_id, professional_id, weekday, opens, closes) values (${T}, ${prof}, ${wd}, '09:00', '18:00')`;
  };
  const setCommission = (on: boolean) =>
    admin`insert into tenant_features (tenant_id, commission_enabled) values (${T}, ${on})
      on conflict (tenant_id) do update set commission_enabled = ${on}`;

  const owner = () => ({ tenantId: T, role: "owner" as const, professionalId: dona });
  const manager = () => ({ tenantId: T, role: "admin" as const, professionalId: null });
  const biaMe = () => ({ tenantId: T, role: "professional" as const, professionalId: bia });

  beforeAll(async () => {
    load = await import("@/features/management/load");
    commission = await import("@/features/team/commission");
    core = await import("@/features/management/core");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Gestão " + sfx}) returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    const [{ id: escova }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Escova',60,10000) returning id`;
    [{ id: dona }] = await admin`insert into professionals (tenant_id, display_name, position, color) values (${T},'Dona',0,'rosa') returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position, bond, salon_pct)
      values (${T},'Bia',1,'partner',60) returning id`;
    [{ id: lu }] = await admin`insert into professionals (tenant_id, display_name, position, bond, rent_cents, rent_period)
      values (${T},'Lu',2,'rent',30000,'month') returning id`;
    [{ id: cris }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Cris',3) returning id`;
    await admin`insert into "user" (id, name, email) values (${ownerUser}, 'Dona', ${ownerUser + "@x.com"})`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${ownerUser}, ${T}, 'owner', ${dona})`;
    await setCommission(true);
    for (const p of [dona, bia, lu, cris]) await weekdays(p);

    const cA = await client(T, "Cliente A", 1);
    const cB = await client(T, "Cliente B", 2);
    const cC = await client(T, "Cliente C", 3);
    // Bia (parceira, salão com 60%): 2 concluídos pagos, 1 falta e 1 confirmado (ocupa, mas não é atendimento)
    await appt(T, svc, cA, bia, "2026-11-03T10:00:00-03:00", "done", 10000);
    await appt(T, escova, cA, bia, "2026-11-04T10:00:00-03:00", "done", 10000);
    await appt(T, svc, cA, bia, "2026-11-05T10:00:00-03:00", "no_show");
    await appt(T, svc, cA, bia, "2026-11-06T14:00:00-03:00", "confirmed");
    // cancelado não ocupa nem conta
    await appt(T, svc, cA, bia, "2026-11-09T10:00:00-03:00", "cancelled");
    // Lu (aluguel mensal de 300,00): recebeu 50,00, deve o aluguel
    await appt(T, svc, cB, lu, "2026-11-10T09:00:00-03:00", "done", 5000);
    // Dona: cliente C já veio em outubro, então não é cliente novo
    await appt(T, svc, cC, dona, "2026-10-15T10:00:00-03:00", "done", 8000);
    await appt(T, svc, cC, dona, "2026-11-11T10:00:00-03:00", "done", 8000);
    // Bloqueios: Bia o dia 12 inteiro; Cris o mês todo (sem expediente); e uma folga futura da Bia
    await admin`insert into blocks (tenant_id, professional_id, starts_at, ends_at) values
      (${T}, ${bia}, '2026-11-12T00:00:00-03:00', '2026-11-13T00:00:00-03:00'),
      (${T}, ${cris}, '2026-11-01T00:00:00-03:00', '2026-12-01T00:00:00-03:00'),
      (${T}, ${bia}, '2026-12-10T00:00:00-03:00', '2026-12-11T00:00:00-03:00')`;

    // Outro salão no mesmo horário: nunca aparece
    [{ id: T2 }] = await admin`insert into tenants (name) values (${"Outro Salão " + sfx}) returning id`;
    const [{ id: svc2 }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T2},'Corte',60,10000) returning id`;
    const [{ id: outra }] = await admin`insert into professionals (tenant_id, display_name) values (${T2},'Outra') returning id`;
    const c2 = await client(T2, "Cliente de fora", 4);
    await appt(T2, svc2, c2, outra, "2026-11-03T10:00:00-03:00", "done", 99000);
    await appt(T2, svc2, c2, outra, "2026-11-04T10:00:00-03:00", "done", 99000);
  });
  afterAll(async () => {
    await admin`delete from "user" where id = ${ownerUser}`;
    await admin`delete from tenants where id in (${T}, ${T2})`;
    await admin.end();
  });

  const pro = (v: { pros: { professionalId: string }[] }, id: string) =>
    v.pros.find((p) => p.professionalId === id) as Awaited<ReturnType<typeof load.loadManagement>>["pros"][number];

  it("dona: vê R$; a pagar é só a parte da Bia; Lu é a receber; ela mesma sem acerto", async () => {
    const v = await load.loadManagement(owner(), NOV, "Novembro", NOW);
    expect(v.period).toEqual({ from: "2026-11-01", to: "2026-12-01", label: "Novembro" });
    expect(v).toMatchObject({ seeMoney: true, commissionEnabled: true });
    expect(pro(v, bia)).toMatchObject({
      name: "Bia",
      bond: "partner",
      isOwner: false,
      appointments: 2,
      receivedCents: 20000,
      shareCents: 8000,
      ticketCents: 10000,
      balanceCents: 8000,
      direction: "pay_professional",
      noShowPct: 33,
    });
    // 20 dias úteis abertos (o dia 12 bloqueado) × 9h; ocupados: 2 concluídos + 1 falta + 1 confirmado
    expect(pro(v, bia).occupancyPct).toBe(core.occupancy(4 * 60, 20 * 9 * 60));
    expect(pro(v, bia).topServices).toEqual([
      { name: "Corte", count: 1 },
      { name: "Escova", count: 1 },
    ]);
    expect(pro(v, lu)).toMatchObject({ bond: "rent", direction: "receive_from_professional", balanceCents: 5000 - 30000 });
    expect(pro(v, dona)).toMatchObject({ isOwner: true, balanceCents: null, direction: null, color: "rosa" });
    // D1: o dinheiro dos clientes de quem aluga é dela; nada disso sai para o salão (o acerto, do salão, fica)
    expect(pro(v, lu)).toMatchObject({ receivedCents: null, shareCents: null, ticketCents: null });
    expect(v.totals.toPayCents).toBe(8000);
    expect(v.totals.appointments).toBe(4);
    expect(v.totals.noShowPct).toBe(20);
    // A e B estrearam em novembro; C já tinha vindo em outubro
    expect(v.totals.newClients).toBe(2);
    // expediente 9h–18h: só manhã e tarde, nessa ordem, de segunda a sexta
    expect(v.heat.filter((c) => c.weekday === 2).map((c) => c.shift)).toEqual(["manha", "tarde"]);
    expect(new Set(v.heat.map((c) => c.weekday))).toEqual(new Set([1, 2, 3, 4, 5]));
    expect(v.heat.every((c) => c.pct === null || (c.pct >= 0 && c.pct <= 100))).toBe(true);
    expect(v.tip?.label).toMatch(/de manhã|à tarde|à noite/);
    expect(JSON.stringify(v)).not.toContain("Outra");
  });

  it("gerente: mesmos números, nenhum centavo, e a comissão nem é calculada", async () => {
    const spy = vi.spyOn(commission, "commissionsInRange");
    try {
      const v = await load.loadManagement(manager(), NOV, "Novembro", NOW);
      const o = await load.loadManagement(owner(), NOV, "Novembro", NOW);
      expect(spy).toHaveBeenCalledTimes(1); // só a chamada da dona
      expect(v.seeMoney).toBe(false);
      expect(v.totals).toEqual({ ...o.totals, toPayCents: null });
      for (const p of v.pros) {
        expect(p).toMatchObject({ receivedCents: null, shareCents: null, ticketCents: null, balanceCents: null, direction: null });
        expect(p.appointments).toBe(pro(o, p.professionalId).appointments);
        expect(p.occupancyPct).toBe(pro(o, p.professionalId).occupancyPct);
      }
      expect(v.heat).toEqual(o.heat);
    } finally {
      spy.mockRestore();
    }
  });

  it("comissão desligada: a dona não vê R$ (e Meus números também não)", async () => {
    await setCommission(false);
    const spy = vi.spyOn(commission, "commissionsInRange");
    try {
      const v = await load.loadManagement(owner(), NOV, "Novembro", NOW);
      expect(v).toMatchObject({ seeMoney: false, commissionEnabled: false });
      expect(v.totals.toPayCents).toBeNull();
      for (const p of v.pros) expect(p).toMatchObject({ receivedCents: null, shareCents: null, ticketCents: null, balanceCents: null });
      const mine = await load.loadMyNumbers(biaMe(), NOV, OCT, "Novembro", NOW);
      expect(mine).toMatchObject({ showMoney: false, shareCents: null, rentCents: null, prevShareCents: null, appointments: 2 });
      // Parceria sem comissão segue com a ocupação: nada de "Você trouxe"
      expect(mine).toMatchObject({ broughtCents: null, prevBroughtCents: null });
      expect(spy).not.toHaveBeenCalled();

      // CLT sem comissão: o valor dos concluídos dela no período ("Você trouxe ao estúdio")
      await admin`update professionals set bond = 'employee' where id = ${bia}`;
      const [{ cents }] = await admin`select coalesce(sum(price_cents), 0)::int as cents from appointments
        where professional_id = ${bia} and status = 'done' and starts_at >= ${NOV[0]} and starts_at < ${NOV[1]}`;
      const clt = await load.loadMyNumbers(biaMe(), NOV, OCT, "Novembro", NOW);
      expect(cents).toBeGreaterThan(0);
      expect(clt).toMatchObject({ bond: "employee", shareCents: null, broughtCents: cents });
    } finally {
      spy.mockRestore();
      await admin`update professionals set bond = 'partner' where id = ${bia}`;
      await setCommission(true);
    }
  });

  it("Meus números traz só a linha dela dos fechamentos e o 'Como recebe' dela; sem comissão, nada disso", async () => {
    const [{ id: closing }] = await admin`insert into payroll_closings (tenant_id, period_start, period_end, closed_by)
      values (${T}, '2026-11-01', '2026-11-30', 'dona') returning id`;
    for (const [pro, bond, total] of [[bia, "partner", 8000], [lu, "rent", 5000]] as const)
      await admin`insert into payroll_lines (tenant_id, closing_id, professional_id, bond, appointments, received_cents, share_cents, rent_cents, adjust_cents, total_cents, direction, detail)
        values (${T}, ${closing}, ${pro}, ${bond}, 2, 20000, ${total}, 0, 0, ${total}, 'pay', '{}'::jsonb)`;
    await admin`update professionals set payout_method = 'pix', payout_details = 'bia@email.com' where id = ${bia}`;
    try {
      const mine = await load.loadMyNumbers(biaMe(), NOV, OCT, "Novembro", NOW);
      expect(mine.closings).toHaveLength(1);
      expect(mine.closings![0]!.lines.map((l) => l.professionalId)).toEqual([bia]);
      expect(mine.payout).toEqual({ method: "pix", details: "bia@email.com" });
      expect(mine.today).toBe("2026-12-04");
      await setCommission(false);
      const off = await load.loadMyNumbers(biaMe(), NOV, OCT, "Novembro", NOW);
      expect(off.closings).toBeNull();
      expect(off.payout).toBeNull();
    } finally {
      await setCommission(true);
      await admin`delete from payroll_closings where id = ${closing}`;
      await admin`update professionals set payout_method = null, payout_details = null where id = ${bia}`;
    }
  });

  it("profissional: recusada na Gestão; Meus números só com os dela", async () => {
    await expect(load.loadManagement(biaMe(), NOV, "Novembro", NOW)).rejects.toThrow("FORBIDDEN");
    const mine = await load.loadMyNumbers(biaMe(), NOV, OCT, "Novembro", NOW);
    expect(mine).toMatchObject({
      period: { from: "2026-11-01", to: "2026-12-01", label: "Novembro" },
      showMoney: true,
      bond: "partner",
      shareCents: 8000,
      rentCents: null,
      prevShareCents: 0,
      appointments: 2,
      noShowPct: 33,
      hoursSummary: "Seg a Sex",
      nextOff: "2026-12-10",
    });
    expect(mine.occupancyPct).toBe(core.occupancy(4 * 60, 20 * 9 * 60));
    expect(typeof mine.dueReturns).toBe("number");
  });

  it("Meus números: sem agenda própria ou de outro salão (RLS) é recusado", async () => {
    await expect(load.loadMyNumbers(owner(), NOV, OCT, "Novembro", NOW)).rejects.toThrow("FORBIDDEN");
    await expect(load.loadMyNumbers(manager(), NOV, OCT, "Novembro", NOW)).rejects.toThrow("FORBIDDEN");
    const semAgenda = { tenantId: T, role: "professional" as const, professionalId: null };
    await expect(load.loadMyNumbers(semAgenda, NOV, OCT, "Novembro", NOW)).rejects.toThrow("FORBIDDEN");
    // a Bia não existe no outro salão: o RLS esconde e nada vaza
    await expect(load.loadMyNumbers({ ...biaMe(), tenantId: T2 }, NOV, OCT, "Novembro", NOW)).rejects.toThrow("FORBIDDEN");
  });

  it("aluguel: Meus números da Lu mostra o aluguel do período", async () => {
    const mine = await load.loadMyNumbers({ tenantId: T, role: "professional", professionalId: lu }, NOV, OCT, "Novembro", NOW);
    expect(mine).toMatchObject({ bond: "rent", rentCents: 30000, shareCents: 5000, appointments: 1 });
  });

  it("serviços mais feitos agrupam pelo id do serviço (dois serviços com o mesmo nome não se somam)", async () => {
    const SEP: [Date, Date] = [new Date("2026-09-01T00:00:00-03:00"), new Date("2026-10-01T00:00:00-03:00")];
    const [{ id: maoA }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Manicure',60,10000) returning id`;
    const [{ id: maoB }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Manicure',30,5000) returning id`;
    const cli = await client(T, "Cliente Setembro", 5);
    await appt(T, maoA, cli, lu, "2026-09-01T10:00:00-03:00", "done");
    await appt(T, maoB, cli, lu, "2026-09-02T10:00:00-03:00", "done");
    await appt(T, maoB, cli, lu, "2026-09-03T10:00:00-03:00", "done");
    const v = await load.loadManagement(owner(), SEP, "setembro", NOW);
    expect(pro(v, lu).topServices).toEqual([
      { name: "Manicure", count: 2 },
      { name: "Manicure", count: 1 },
    ]);
  });

  it("inativa só com atendimentos confirmados: a dona vê R$ 0 (não '—'); a gerente segue sem valor", async () => {
    const AUG: [Date, Date] = [new Date("2026-08-01T00:00:00-03:00"), new Date("2026-09-01T00:00:00-03:00")];
    const [{ id: duda }] = await admin`insert into professionals (tenant_id, display_name, position, bond, salon_pct, active)
      values (${T},'Duda',4,'partner',60,false) returning id`;
    const cli = await client(T, "Cliente Agosto", 6);
    await appt(T, svc, cli, duda, "2026-08-03T10:00:00-03:00", "confirmed");
    const v = await load.loadManagement(owner(), AUG, "agosto", NOW);
    expect(pro(v, duda)).toMatchObject({
      appointments: 0,
      receivedCents: 0,
      shareCents: 0,
      balanceCents: 0,
      ticketCents: null,
    });
    const m = await load.loadManagement(manager(), AUG, "agosto", NOW);
    expect(pro(m, duda)).toMatchObject({ receivedCents: null, shareCents: null, balanceCents: null });
  });

  it("profissional sem expediente no período: ocupação null, nunca 0% nem 100%", async () => {
    const v = await load.loadManagement(owner(), NOV, "Novembro", NOW);
    expect(pro(v, cris)).toMatchObject({ occupancyPct: null, appointments: 0, noShowPct: null });
    const mine = await load.loadMyNumbers({ tenantId: T, role: "professional", professionalId: cris }, NOV, OCT, "Novembro", NOW);
    expect(mine.occupancyPct).toBeNull();
  });
});
