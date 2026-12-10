// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("lista de espera (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, ana: string, bia: string, s1: string, s2: string, sB: string;
  let m: typeof import("@/features/waitlist/core");
  let withTenant: typeof import("@/db/client").withTenant;
  const NOW = new Date("2031-03-05T12:00:00Z");
  const base = (clientId: string, serviceIds: string[]) => ({ clientId, serviceIds, weekdays: [4], shifts: ["tarde" as const], source: "owner" as const });
  const add = (tenant: string, clientId: string, serviceIds: string[], at = NOW) =>
    withTenant(tenant, (tx) => m.addToWaitlist(tx, tenant, base(clientId, serviceIds), at));

  beforeAll(async () => {
    m = await import("@/features/waitlist/core");
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 1 });
    [{ id: A }] = await admin`insert into tenants (name) values ('Estúdio Espera A') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Estúdio Espera B') returning id`;
    [{ id: ana }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Ana','+5511977100001') returning id`;
    [{ id: bia }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Bia','+5511977100002') returning id`;
    [{ id: s1 }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Corte',60,5000) returning id`;
    [{ id: s2 }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Escova',30,3000) returning id`;
    [{ id: sB }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${B},'Corte B',60,5000) returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id in (${A}, ${B})`;
    await admin.end();
  });

  it("grava com validade de 30 dias", async () => {
    const res = await add(A, ana, [s1]);
    expect(res.ok).toBe(true);
    const [row] = await admin`select status, source, weekdays, shifts, expires_at from waitlist_entries where tenant_id = ${A} and client_id = ${ana}`;
    expect(row.status).toBe("waiting");
    expect(new Date(row.expires_at).getTime() - NOW.getTime()).toBe(30 * 86_400_000);
    expect(row.shifts).toEqual(["tarde"]);
  });

  it("repetir cliente e serviços devolve WAITLIST_DUPLICATE, inclusive em outra ordem", async () => {
    expect(await add(A, ana, [s1])).toMatchObject({ ok: false, code: "WAITLIST_DUPLICATE" });
    expect((await add(A, bia, [s1, s2])).ok).toBe(true);
    expect(await add(A, bia, [s2, s1])).toMatchObject({ ok: false, code: "WAITLIST_DUPLICATE" });
    // conjunto diferente é outra entrada
    expect((await add(A, bia, [s2])).ok).toBe(true);
  });

  it("serviço de outro estabelecimento ou nenhum serviço não entram", async () => {
    expect(await add(A, ana, [sB])).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await add(A, ana, [])).toMatchObject({ ok: false, code: "VALIDATION" });
  });

  it("listWaitlist não traz vencida nem removida; mais antigas primeiro", async () => {
    const [{ id: cleo }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Cleo','+5511977100003') returning id`;
    const [{ id: dani }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Dani','+5511977100004') returning id`;
    const old = await add(A, cleo, [s1], new Date("2031-01-01T12:00:00Z")); // venceu em 31/01
    const gone = await add(A, dani, [s1]);
    if (!old.ok || !gone.ok) throw new Error("setup");
    expect(await withTenant(A, (tx) => m.removeFromWaitlist(tx, gone.data.id))).toBe(true);
    expect(await withTenant(A, (tx) => m.removeFromWaitlist(tx, gone.data.id))).toBe(false);

    const list = await withTenant(A, (tx) => m.listWaitlist(tx, NOW));
    const ids = list.map((e) => e.id);
    expect(ids).not.toContain(old.data.id);
    expect(ids).not.toContain(gone.data.id);
    expect(list.map((e) => e.clientId)).toEqual([ana, bia, bia]);
  });

  it("markBooked tira da fila uma vez só", async () => {
    const [{ id: eva }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Eva','+5511977100005') returning id`;
    const res = await add(A, eva, [s1]);
    if (!res.ok) throw new Error("setup");
    const [{ id: appt }] = [{ id: "00000000-0000-4000-8000-000000000001" }];
    expect(await withTenant(A, (tx) => m.markBooked(tx, res.data.id, eva, appt))).toBe(true);
    expect(await withTenant(A, (tx) => m.markBooked(tx, res.data.id, eva, appt))).toBe(false);
    const list = await withTenant(A, (tx) => m.listWaitlist(tx, NOW));
    expect(list.map((e) => e.id)).not.toContain(res.data.id);
  });

  it("RLS: outro estabelecimento não vê nem mexe", async () => {
    const list = await withTenant(B, (tx) => m.listWaitlist(tx, NOW));
    expect(list).toHaveLength(0);
    const [row] = await admin`select id from waitlist_entries where tenant_id = ${A} limit 1`;
    expect(await withTenant(B, (tx) => m.removeFromWaitlist(tx, row.id))).toBe(false);
    // cliente de outro estabelecimento não entra, com erro claro (não estoura na FK composta)
    expect(await add(B, ana, [sB])).toMatchObject({ ok: false, code: "NOT_FOUND", field: "clientId" });
  });
});
