// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("fila de espera em Vagas (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, ana: string, bia: string, cris: string, dani: string, svc: string, e1: string, e2: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let listQueue: typeof import("@/features/waitlist/core").listQueue;
  let clientWaitlist: typeof import("@/features/waitlist/core").clientWaitlist;
  const now = new Date("2030-05-10T12:00:00-03:00");
  const slot = (h: number) => new Date(`2030-05-16T${String(h).padStart(2, "0")}:00:00-03:00`);

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ listQueue, clientWaitlist } = await import("@/features/waitlist/core"));
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Fila') returning id`;
    [{ id: ana }] = await admin`insert into clients (tenant_id,name) values (${T},'Ana Souza') returning id`;
    [{ id: bia }] = await admin`insert into clients (tenant_id,name) values (${T},'Bia Lima') returning id`;
    [{ id: cris }] = await admin`insert into clients (tenant_id,name) values (${T},'Cris Alves') returning id`;
    [{ id: dani }] = await admin`insert into clients (tenant_id,name) values (${T},'Dani Vencida') returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,5000) returning id`;
    // Bia pediu antes da Ana: ordem pela criação, não pelo nome
    [{ id: e2 }] = await admin`insert into waitlist_entries (tenant_id,client_id,service_ids,weekdays,shifts,expires_at,created_at)
      values (${T},${bia},${[svc]}::uuid[],'{2,4}','{manha}','2030-06-10','2030-05-01') returning id`;
    [{ id: e1 }] = await admin`insert into waitlist_entries (tenant_id,client_id,service_ids,weekdays,shifts,expires_at,created_at)
      values (${T},${ana},${[svc]}::uuid[],'{}','{}','2030-06-10','2030-05-02') returning id`;
    await admin`insert into waitlist_entries (tenant_id,client_id,service_ids,weekdays,shifts,expires_at,created_at,source)
      values (${T},${cris},${[svc]}::uuid[],'{6}','{tarde}','2030-06-10','2030-05-03','public') returning id`;
    await admin`insert into waitlist_entries (tenant_id,client_id,service_ids,weekdays,shifts,expires_at,created_at)
      values (${T},${dani},${[svc]}::uuid[],'{}','{}','2030-05-05','2030-04-01')`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  it("lista só quem espera e não venceu, a mais antiga primeiro", async () => {
    const q = await withTenant(T, (tx) => listQueue(tx, now));
    expect(q.map((r) => r.clientName)).toEqual(["Bia Lima", "Ana Souza", "Cris Alves"]);
    expect(q[0]).toMatchObject({ services: "Corte", preference: "ter/qui de manhã", source: "owner", offer: null });
    expect(q[2]).toMatchObject({ source: "public", clientId: cris });
  });

  it("a oferta é a mais recente que não seja o aviso antigo", async () => {
    await admin`insert into waitlist_offers (tenant_id,entry_id,slot_start,stage,question_at)
      values (${T},${e1},${slot(9)},'declined','2030-05-08T10:00:00-03:00')`;
    await admin`insert into waitlist_offers (tenant_id,entry_id,slot_start,stage,question_at)
      values (${T},${e1},${slot(14)},'offered','2030-05-09T10:00:00-03:00')`;
    await admin`insert into waitlist_offers (tenant_id,entry_id,slot_start,stage) values (${T},${e2},${slot(9)},'notified')`;
    const q = await withTenant(T, (tx) => listQueue(tx, now));
    const byName = Object.fromEntries(q.map((r) => [r.clientName, r.offer]));
    expect(byName["Ana Souza"]).toEqual({ stage: "offered", at: new Date("2030-05-09T10:00:00-03:00") });
    expect(byName["Bia Lima"]).toBeNull();
  });

  it("a ficha da cliente traz a mesma situação", async () => {
    const [w] = await withTenant(T, (tx) => clientWaitlist(tx, ana, now));
    expect(w.offer).toEqual({ stage: "offered", at: new Date("2030-05-09T10:00:00-03:00") });
    const [b] = await withTenant(T, (tx) => clientWaitlist(tx, bia, now));
    expect(b.offer).toBeNull();
  });
});
