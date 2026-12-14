// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("situação da oferta no sino (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, ana: string, svc: string, e1: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let load: typeof import("@/features/waitlist/offers-state").loadOpeningOffers;
  const slot = new Date("2030-05-16T14:00:00-03:00");
  const opening = () => ({
    slotStart: slot,
    date: "2030-05-16",
    time: "14:00",
    serviceId: svc,
    serviceIds: [svc],
    serviceName: "Corte",
    entries: [{ id: e1, clientId: ana, clientName: "Ana Souza" }],
  });

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ loadOpeningOffers: load } = await import("@/features/waitlist/offers-state"));
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Sino Oferta') returning id`;
    [{ id: ana }] = await admin`insert into clients (tenant_id,name) values (${T},'Ana Souza') returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,5000) returning id`;
    [{ id: e1 }] = await admin`insert into waitlist_entries (tenant_id,client_id,service_ids,weekdays,shifts,expires_at)
      values (${T},${ana},${[svc]}::uuid[],'{4}','{tarde}','2030-06-10') returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("ignora o aviso antigo e devolve a oferta aberta com a hora da pergunta", async () => {
    await admin`insert into waitlist_offers (tenant_id,entry_id,slot_start,stage) values (${T},${e1},${slot},'notified')`;
    expect((await withTenant(T, (tx) => load(tx, [opening()]))).size).toBe(0);
    await admin`update waitlist_offers set stage='offered', question_at='2030-05-14T12:00:00-03:00' where entry_id=${e1}`;
    const m = await withTenant(T, (tx) => load(tx, [opening()]));
    expect([...m.values()]).toEqual([{ stage: "offered", at: new Date("2030-05-14T12:00:00-03:00").toISOString() }]);
  });
});
