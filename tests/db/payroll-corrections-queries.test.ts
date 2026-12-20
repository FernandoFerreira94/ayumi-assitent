// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/**
 * `pendingCorrections` olha os fechamentos dos últimos 90 dias: o custo em consultas não pode crescer 3 por
 * fechamento (comissão + vínculos + dias trabalhados). Os vínculos e os dias vêm uma vez só para todos.
 */
d("correções do fechamento: consultas (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, dona: string, lu: string, bia: string;
  const sfx = Date.now();
  const TODAY = "2026-12-20";
  let queries: typeof import("@/features/payroll/queries");
  let client: typeof import("@/db/client");

  const closing = async (start: string, end: string) =>
    (await admin`insert into payroll_closings (tenant_id, period_start, period_end, closed_by) values (${T}, ${start}, ${end}, 'dona') returning id`)[0]!
      .id as string;
  const line = (closingId: string, pro: string, bond: string, share: number, rent: number, total: number, dir: string) =>
    admin`insert into payroll_lines (tenant_id, closing_id, professional_id, bond, appointments, received_cents, share_cents, rent_cents, adjust_cents, total_cents, direction, detail)
      values (${T}, ${closingId}, ${pro}, ${bond}, 1, 10000, ${share}, ${rent}, 0, ${total}, ${dir}, '{}'::jsonb)`;
  const draft = () => client.withTenant(T, (tx) => queries.draftOpenPeriod(tx, dona, TODAY));
  // Por profissional: é a unidade que roda as correções (o agregado repete isso para cada uma)
  const executes = () =>
    client.withTenant(T, async (tx) => {
      const spy = vi.spyOn(tx, "execute");
      await queries.draftOpenPeriodFor(tx, bia, dona, TODAY);
      return spy.mock.calls.length;
    });

  beforeAll(async () => {
    queries = await import("@/features/payroll/queries");
    client = await import("@/db/client");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name) values (${"Salão CQ " + sfx}) returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    [{ id: dona }] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Dona',0) returning id`;
    [{ id: bia }] = await admin`insert into professionals (tenant_id, display_name, position, bond, salon_pct) values (${T},'Bia',1,'partner',60) returning id`;
    [{ id: lu }] = await admin`insert into professionals (tenant_id, display_name, position, bond, rent_cents, rent_period) values (${T},'Lu',2,'rent',90000,'month') returning id`;
    await admin`insert into tenant_features (tenant_id, commission_enabled, payroll_period) values (${T}, true, 'semimonthly')`;
    const [{ id: cli }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cliente',${"+55119" + String(sfx).slice(-8)}) returning id`;
    for (const [pro, at] of [
      [bia, "2026-10-03T10:00:00-03:00"],
      [bia, "2026-11-04T10:00:00-03:00"],
      [bia, "2026-11-20T10:00:00-03:00"],
      [lu, "2026-11-04T11:00:00-03:00"],
      [lu, "2026-11-20T11:00:00-03:00"],
    ] as const) {
      const [{ id }] = await admin`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
        values (${T}, ${cli}, ${svc}, ${pro}, ${at}::timestamptz, ${at}::timestamptz + interval '1 hour', 10000, 'done') returning id`;
      await admin`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions) values (${T}, ${cli}, ${id}, 'payment', 10000, 0)`;
    }
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("correções: o fechamento que gravou menos que o de hoje gera a diferença (resultado numérico)", async () => {
    // 1ª quinzena de nov: Bia gravada com R$ 10 a menos que o de hoje (4000); 2ª quinzena de nov: Lu gravada sem o aluguel de 900 (0 em vez de 90000)
    const c1 = await closing("2026-11-01", "2026-11-15");
    await line(c1, bia, "partner", 3000, 0, 3000, "pay");
    const c2 = await closing("2026-11-16", "2026-11-30");
    await line(c2, lu, "rent", 0, 0, 0, "pay");
    const p = await draft();
    const bi = p!.lines.find((l) => l.professionalId === bia)!;
    const lj = p!.lines.find((l) => l.professionalId === lu)!;
    // Bia não tinha linha no 2º fechamento: os R$ 40 de hoje viram correção também
    expect(bi.adjustments.map((a) => [a.originClosingId, a.amountCents])).toEqual([[c1, 1000], [c2, 4000]]);
    expect(lj.adjustments.map((a) => [a.originClosingId, a.amountCents])).toEqual([[c2, -90000]]);
  });

  it("consultas: cada fechamento a mais custa no máximo 1 consulta (não 3)", async () => {
    const base = await executes();
    await closing("2026-10-01", "2026-10-15");
    await closing("2026-10-16", "2026-10-31");
    const more = await executes();
    expect(more - base).toBeLessThanOrEqual(2);
  });
});
