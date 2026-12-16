// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/**
 * A Gestão em período de fechamento usa a MESMA regra de aluguel do fechamento (mês cobrado uma vez, onde ele termina):
 * aluguel mensal de R$ 900 com fechamento quinzenal = 0 na 1ª quinzena e 900 na 2ª, na Gestão e na prévia do fechamento.
 * Mês e datas escolhidas seguem a regra antiga (`byClosing` falso).
 */
d("Gestão: aluguel pela regra do fechamento (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, dona: string, lu: string;
  const sfx = Date.now();
  let load: typeof import("@/features/management/load");
  let queries: typeof import("@/features/payroll/queries");
  let client: typeof import("@/db/client");
  const TODAY = "2026-12-20";
  const NOW = new Date(`${TODAY}T12:00:00-03:00`);
  const range = (from: string, to: string): [Date, Date] => [new Date(`${from}T00:00:00-03:00`), new Date(`${to}T00:00:00-03:00`)];
  const FIRST = range("2026-12-01", "2026-12-16");
  const SECOND = range("2026-12-16", "2027-01-01");
  const owner = () => ({ tenantId: T, role: "owner" as const, professionalId: dona });

  beforeAll(async () => {
    load = await import("@/features/management/load");
    queries = await import("@/features/payroll/queries");
    client = await import("@/db/client");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão GR " + sfx}) returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    [{ id: dona }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Dona',0) returning id`;
    [{ id: lu }] = await admin`insert into professionals (tenant_id, display_name, position, bond, rent_cents, rent_period) values (${T},'Lu',1,'rent',90000,'month') returning id`;
    await admin`insert into tenant_features (tenant_id, commission_enabled, payroll_period) values (${T}, true, 'semimonthly')`;
    const [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente',${"+55119" + String(sfx).slice(-8)}) returning id`;
    for (const at of ["2026-12-03T11:00:00-03:00", "2026-12-18T11:00:00-03:00"])
      await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
        values (${T}, ${cli}, ${svc}, ${lu}, ${at}::timestamptz, ${at}::timestamptz + interval '1 hour', 10000, 'done')`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  const luOf = (v: Awaited<ReturnType<typeof load.loadManagement>>) => v.pros.find((p) => p.professionalId === lu)!;

  it("por fechamento: 1 a 15 = 0 e 16 a 31 = R$ 900 (saldo e 'a pagar')", async () => {
    const first = luOf(await load.loadManagement(owner(), FIRST, "1 a 15 dez", NOW, { byClosing: true }));
    const second = await load.loadManagement(owner(), SECOND, "16 a 31 dez", NOW, { byClosing: true });
    expect(first.balanceCents).toBe(0);
    expect(luOf(second)).toMatchObject({ balanceCents: -90000, direction: "receive_from_professional" });
    expect(second.totals.toPayCents).toBe(0);
  });

  it("mês e datas escolhidas seguem como estão (aluguel do mês inteiro em qualquer recorte)", async () => {
    const half = luOf(await load.loadManagement(owner(), FIRST, "1 a 15 dez", NOW));
    expect(half.balanceCents).toBe(-90000);
  });

  it("bate com o fechamento: a linha da prévia e `closingRentOf` dão o mesmo aluguel", async () => {
    const preview = await client.withTenant(T, (tx) => queries.draftOpenPeriod(tx, dona, TODAY));
    expect(preview!.period).toEqual({ start: "2026-12-16", end: "2026-12-31" });
    const line = preview!.lines.find((l) => l.professionalId === lu)!;
    const view = luOf(await load.loadManagement(owner(), SECOND, "16 a 31 dez", NOW, { byClosing: true }));
    expect(line.rentCents).toBe(90000);
    expect(view.balanceCents).toBe(-line.rentCents);
    expect(await client.withTenant(T, (tx) => queries.closingRentOf(tx, lu, preview!.period))).toBe(line.rentCents);
    expect(await client.withTenant(T, (tx) => queries.closingRentOf(tx, lu, { start: "2026-12-01", end: "2026-12-15" }))).toBe(0);
  });
});
