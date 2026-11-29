// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("duração ajustada no agendar (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, cli: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let core: typeof import("@/features/appointments/core");

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    core = await import("@/features/appointments/core");
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio Duração') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana','+5511977773333') returning id`;
  });
  afterAll(async () => admin.end());

  const book = (time: string, durationMin?: number | null) =>
    withTenant(T, (tx) =>
      core.insertAppointment(tx, T, { clientId: cli, serviceIds: [svc], date: "2030-05-14", time, durationMin }),
    );
  const row = async (id: string) =>
    (
      await admin`select extract(epoch from ends_at - starts_at)::int / 60 as min, price_cents from appointments where id = ${id}`
    )[0];

  it("sem duração ajustada usa a do catálogo", async () => {
    const r = await book("09:00");
    if (!r.ok) throw new Error(r.code);
    expect(await row(r.data.id)).toMatchObject({ min: 60, price_cents: 8000 });
  });

  it("duração ajustada muda só o término; o valor continua o do serviço", async () => {
    const r = await book("11:00", 90);
    if (!r.ok) throw new Error(r.code);
    expect(await row(r.data.id)).toMatchObject({ min: 90, price_cents: 8000 });
    // o catálogo não muda
    const [s] = await admin`select duration_min from services where id = ${svc}`;
    expect(s.duration_min).toBe(60);
  });

  it("duração fora da regra é recusada", async () => {
    expect(await book("14:00", 50)).toMatchObject({ ok: false, code: "VALIDATION", field: "durationMin" });
    expect(await book("14:00", 495)).toMatchObject({ ok: false, code: "VALIDATION", field: "durationMin" });
  });

  it("duração maior que atravessa o próximo horário dá SLOT_TAKEN", async () => {
    // 09:00–10:00 já existe; 08:00 com 1h15 atravessa
    expect(await book("08:00", 75)).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect((await book("08:00", 60)).ok).toBe(true);
  });
});
