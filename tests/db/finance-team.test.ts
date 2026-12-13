// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Aba Equipe do Financeiro: faturado por profissional, por semana e por serviço. */
d("Financeiro › Equipe (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, T2: string, svcA: string, svcB: string, bia: string, carla: string;
  const sfx = Date.now();
  let queries: typeof import("@/features/finance/team/queries");
  let client: typeof import("@/db/client");

  const NOV: [Date, Date] = [new Date("2026-11-01T00:00:00-03:00"), new Date("2026-12-01T00:00:00-03:00")];

  const newClient = async (tenant: string, n: number) =>
    (
      await admin`insert into clients (tenant_id,name,phone_e164) values (${tenant},${"Cliente " + n},${"+55118" + String(sfx + n).slice(-8)}) returning id`
    )[0]!.id as string;
  const appt = async (tenant: string, service: string, cli: string, prof: string, at: string, status: string, paid = 0) => {
    const [{ id }] =
      await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${tenant}, ${cli}, ${service}, ${prof}, ${at}::timestamptz, ${at}::timestamptz + interval '1 hour', 10000, ${status}) returning id`;
    if (paid)
      await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions)
        values (${tenant}, ${cli}, ${id}, 'payment', ${paid}, 0)`;
  };
  const service = async (tenant: string, name: string) =>
    (
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${tenant},${name},60,10000) returning id`
    )[0]!.id as string;

  beforeAll(async () => {
    queries = await import("@/features/finance/team/queries");
    client = await import("@/db/client");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão Equipe " + sfx}) returning id`;
    svcA = await service(T, "Corte");
    svcB = await service(T, "Escova");
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position, color, bond, salon_pct)
      values (${T},'Bia',1,'rosa','partner',60) returning id`;
    [{ id: carla }] = await admin`insert into professionals (tenant_id, display_name, position, bond, rent_cents, rent_period)
      values (${T},'Carla',2,'rent',80000,'month') returning id`;

    const c = await newClient(T, 1);
    await appt(T, svcA, c, bia, "2026-11-03T10:00:00-03:00", "done", 10000);
    await appt(T, svcB, c, bia, "2026-11-09T10:00:00-03:00", "done", 5000);
    await appt(T, svcA, c, bia, "2026-11-10T10:00:00-03:00", "no_show");
    // 22h no dia 30 ainda é novembro no fuso do salão (já é dezembro em UTC)
    await appt(T, svcA, c, carla, "2026-11-30T22:00:00-03:00", "done", 7000);

    [{ id: T2 }] = await admin`insert into tenants (name) values (${"Outro Salão " + sfx}) returning id`;
    const svc2 = await service(T2, "Corte");
    const [{ id: outra }] = await admin`insert into professionals (tenant_id, display_name) values (${T2},'Outra') returning id`;
    await appt(T2, svc2, await newClient(T2, 2), outra, "2026-11-03T10:00:00-03:00", "done", 99000);
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${T2})`;
    await admin.end();
  });

  it("faturado por semana: faixa de 7 dias no fuso do salão, só do próprio salão", async () => {
    const rows = await client.withTenant(T, (tx) => queries.weeklyRevenue(tx, NOV));
    expect(rows).toHaveLength(3);
    expect(rows).toEqual(
      expect.arrayContaining([
        { professionalId: bia, week: 0, cents: 10000 },
        { professionalId: bia, week: 1, cents: 5000 },
        { professionalId: carla, week: 4, cents: 7000 },
      ]),
    );
  });

  it("serviços que mais rendem: ordenados por valor, do salão todo ou de uma profissional", async () => {
    const all = await client.withTenant(T, (tx) => queries.serviceRevenue(tx, NOV));
    expect(all).toEqual([
      { serviceId: svcA, name: "Corte", cents: 17000, count: 2 },
      { serviceId: svcB, name: "Escova", cents: 5000, count: 1 },
    ]);
    const hers = await client.withTenant(T, (tx) => queries.serviceRevenue(tx, NOV, bia));
    expect(hers.map((s) => [s.serviceId, s.cents])).toEqual([
      [svcA, 10000],
      [svcB, 5000],
    ]);
  });
});
