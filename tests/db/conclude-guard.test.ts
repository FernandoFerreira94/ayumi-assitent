// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("trava de concluir horário futuro (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string;
  const now = new Date();
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000);
  const appt = async (h: number, status = "confirmed") =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${T},${C},${S},${at(h).toISOString()},${at(h + 1).toISOString()},8000,${status}) returning id`
    )[0].id as string;
  const statusOf = async (id: string) => (await admin`select status from appointments where id = ${id}`)[0].status;
  const set = async (id: string, status: "done" | "confirmed") => {
    const { withTenant } = await import("@/db/client");
    const core = await import("@/features/appointments/core");
    return withTenant(T, (tx) => core.setStatus(tx, id, status, now));
  };

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Trava') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Esmaltação',60,8000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Souza','+5511977770002') returning id`;
  });
  afterAll(async () => admin.end());

  it("recusa concluir horário futuro e não muda o status", async () => {
    const id = await appt(48);
    expect(await set(id, "done")).toMatchObject({ ok: false, code: "DONE_TOO_EARLY" });
    expect(await statusOf(id)).toBe("confirmed");
  });

  it("conclui horário que já começou", async () => {
    const id = await appt(-3);
    expect(await set(id, "done")).toMatchObject({ ok: true });
    expect(await statusOf(id)).toBe("done");
  });
});
