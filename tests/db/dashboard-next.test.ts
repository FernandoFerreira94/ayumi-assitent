// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("próxima cliente do Painel: loadNext (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, ana: string, bia: string, cris: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let listDay: typeof import("@/features/appointments/core").listDay;
  let loadNext: typeof import("@/features/dashboard/next").loadNext;
  let dayRange: typeof import("@/lib/dates").dayRange;

  const DAY = "2030-03-10";
  // 09:00 em São Paulo: antes de todos os horários do dia
  const now = new Date("2030-03-10T12:00:00Z");

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ listDay } = await import("@/features/appointments/core"));
    ({ loadNext } = await import("@/features/dashboard/next"));
    ({ dayRange } = await import("@/lib/dates"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Próximos') returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents)
      values (${T},'Unha',60,5000) returning id`;
    const client = async (name: string, phone: string) =>
      (await admin`insert into clients (tenant_id,name,phone_e164,notes) values (${T},${name},${phone},${"nota " + name}) returning id`)[0]
        .id as string;
    ana = await client("Ana", "+5511977771111");
    bia = await client("Bia", "+5511977772222");
    cris = await client("Cris", "+5511977773333");
  });
  afterAll(async () => admin.end());

  const insert = async (cli: string, start: string, status: string) => {
    const [{ id }] = await admin`
      insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${cli},${svc},${start},${start}::timestamptz + interval '1 hour',5000,${status}) returning id`;
    await admin`insert into appointment_services (appointment_id,tenant_id,service_id,position,price_cents,duration_min)
      values (${id},${T},${svc},0,5000,60)`;
    return id as string;
  };
  const run = () =>
    withTenant(T, async (tx) => {
      const rows = await listDay(tx, dayRange(DAY));
      return loadNext(tx, rows, DAY, now);
    });

  it("devolve a próxima aberta com visitas e quem vem depois", async () => {
    await insert(bia, "2030-03-01T13:00:00Z", "done"); // visita anterior da Bia
    await insert(ana, "2030-03-10T13:00:00Z", "done");
    const id = await insert(bia, "2030-03-10T15:00:00Z", "confirmed");
    await insert(cris, "2030-03-10T17:00:00Z", "pending_confirmation");

    const next = await run();
    expect(next).toMatchObject({
      appointmentId: id,
      clientId: bia,
      clientName: "Bia",
      serviceName: "Unha",
      status: "confirmed",
      current: false,
      visits: 1,
      clientNotes: "nota Bia",
      after: { name: "Cris" },
    });
    expect(next?.lastVisit).not.toBeNull();
  });

  it("devolve null quando não sobra ninguém aberto", async () => {
    await admin`update appointments set status = 'done' where tenant_id = ${T} and starts_at::date = ${DAY}`;
    expect(await run()).toBeNull();
  });
});
