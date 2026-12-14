// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("tabelas do horário fixo (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let tenant: string, other: string, clientId: string, serviceId: string, pkgId: string;

  const slot = (over: { everyWeeks?: number; endedAt?: Date | null } = {}) =>
    admin`insert into fixed_slots (tenant_id, client_id, client_package_id, service_ids, weekday, time, every_weeks, starts_on, ended_at)
      values (${tenant}, ${clientId}, ${pkgId}, ${[serviceId]}::uuid[], 5, '18:00', ${over.everyWeeks ?? 1}, '2031-12-14', ${over.endedAt ?? null})
      returning id`;

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    [{ id: tenant }] = await admin`insert into tenants (name) values ('Studio Fixo Schema') returning id`;
    [{ id: other }] = await admin`insert into tenants (name) values ('Studio Vizinho') returning id`;
    [{ id: clientId }] = await admin`insert into clients (tenant_id, name) values (${tenant}, 'Cliente') returning id`;
    [{ id: serviceId }] =
      await admin`insert into services (tenant_id, name, duration_min, price_cents) values (${tenant}, 'Corte', 60, 10000) returning id`;
    [{ id: pkgId }] =
      await admin`insert into client_packages (tenant_id, client_id, name, service_id, service_ids, sessions_total, price_cents, sold_on)
      values (${tenant}, ${clientId}, 'Pacote 4', ${serviceId}, ${[serviceId]}::uuid[], 4, 40000, '2031-12-01') returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${tenant}, ${other})`;
    await admin.end();
  });

  it("só aceita 1 horário fixo ativo por pacote (encerrado não conta)", async () => {
    await slot({ endedAt: new Date() });
    await expect(slot()).resolves.toHaveLength(1);
    await expect(slot()).rejects.toMatchObject({ code: "23505" });
  });

  it("repete só a cada 1, 2 ou 4 semanas", async () => {
    await expect(slot({ everyWeeks: 3, endedAt: new Date() })).rejects.toMatchObject({ code: "23514" });
  });

  it("não repete o mesmo horário nem a mesma data da série, mesmo cancelado", async () => {
    const [s] = await slot({ endedAt: new Date() });
    const appt = (startsAt: string, fixedDate: string, status = "cancelled") =>
      admin`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status, fixed_slot_id, fixed_date)
        values (${tenant}, ${clientId}, ${serviceId}, ${startsAt}, ${startsAt}::timestamptz + interval '1 hour', 10000, ${status}, ${s!.id}, ${fixedDate})`;
    await appt("2031-12-19T21:00:00Z", "2031-12-19");
    await expect(appt("2031-12-19T21:00:00Z", "2031-12-26")).rejects.toMatchObject({ code: "23505" });
    await expect(appt("2031-12-20T21:00:00Z", "2031-12-19")).rejects.toMatchObject({ code: "23505" });
  });

  it("RLS: outro estúdio não vê o horário fixo nem as datas não marcadas", async () => {
    const [s] = await slot({ endedAt: new Date() });
    await admin`insert into fixed_slot_misses (tenant_id, fixed_slot_id, on_date, reason) values (${tenant}, ${s!.id}, '2031-12-19', 'busy')`;
    const seen = (tenantId: string) =>
      admin.begin(async (tx) => {
        await tx`select set_config('app.tenant_id', ${tenantId}, true)`;
        await tx`set local role app_user`;
        const [a] = await tx`select count(*)::int n from fixed_slots`;
        const [b] = await tx`select count(*)::int n from fixed_slot_misses`;
        return [a!.n as number, b!.n as number];
      });
    expect(await seen(other)).toEqual([0, 0]);
    const [slots, misses] = await seen(tenant);
    expect(slots).toBeGreaterThan(0);
    expect(misses).toBe(1);
  });
});
