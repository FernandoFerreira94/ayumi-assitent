// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("ofertas de remarcar: isolamento por estúdio (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, offerA: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let rescheduleOffers: typeof import("@/db/schema").rescheduleOffers;

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ rescheduleOffers } = await import("@/db/schema"));
    admin = postgres(url!, { max: 1 });
    await admin`delete from tenants`;
    [{ id: A }] = await admin`insert into tenants (name) values ('A') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('B') returning id`;
    const [{ id: s }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Gel',60,1000) returning id`;
    const [{ id: c }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Ana','+5511900000001') returning id`;
    const [{ id: ap }] = await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents)
      values (${A},${c},${s},'2030-01-10T13:00:00Z','2030-01-10T14:00:00Z',1000) returning id`;
    [{ id: offerA }] = await admin`insert into reschedule_offers (tenant_id, appointment_id, slots)
      values (${A},${ap},'[]'::jsonb) returning id`;
  });
  afterAll(async () => admin.end());

  it("o dono do estúdio lê a própria oferta; outro estúdio não vê nada", async () => {
    expect(await withTenant(A, (tx) => tx.select({ id: rescheduleOffers.id }).from(rescheduleOffers))).toEqual([
      { id: offerA },
    ]);
    expect(await withTenant(B, (tx) => tx.select({ id: rescheduleOffers.id }).from(rescheduleOffers))).toEqual([]);
  });

  it("estúdio novo começa com 'remarcar sozinho' ligado", async () => {
    expect((await admin`select reschedule_offer_auto from tenants where id = ${A}`)[0].reschedule_offer_auto).toBe(true);
  });
});
