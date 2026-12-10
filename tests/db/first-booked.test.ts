// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("firstBookedDate (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, C: string;
  const now = new Date("2026-12-09T12:00:00-03:00");

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Studio') returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana','+5511911111111') returning id`;
    const [{ id: s }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,5000) returning id`;
    const add = (start: string, status: string) => {
      const st = new Date(start);
      return admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
        values (${T},${C},${s},${st},${new Date(st.getTime() + 3_600_000)},5000,${status})`;
    };
    await add("2026-12-08T10:00:00-03:00", "confirmed"); // passado
    await add("2026-12-10T10:00:00-03:00", "cancelled"); // cancelado
    await add("2026-12-20T10:00:00-03:00", "confirmed");
    await add("2026-12-15T10:00:00-03:00", "pending_confirmation");
  });

  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  it("ignora cancelados e passados", async () => {
    const { withTenant } = await import("@/db/client");
    const { firstBookedDate } = await import("@/features/payments/package-link-schedule");
    expect(await withTenant(T, (tx) => firstBookedDate(tx, C, now))).toBe("2026-12-15");
  });

  it("sem sessão futura devolve null", async () => {
    const { withTenant } = await import("@/db/client");
    const { firstBookedDate } = await import("@/features/payments/package-link-schedule");
    expect(await withTenant(T, (tx) => firstBookedDate(tx, C, new Date("2027-01-01T00:00:00-03:00")))).toBeNull();
  });
});
