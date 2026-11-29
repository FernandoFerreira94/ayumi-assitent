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

  describe("extra (migration 0068)", () => {
    const extraRow = async (id: string) =>
      (await admin`select price_cents, discount_cents, extra_cents, extra_label from appointments where id = ${id}`)[0];
    const bookExtra = (time: string, extra: { cents: number; label: string | null } | null) =>
      withTenant(T, (tx) =>
        core.insertAppointment(tx, T, { clientId: cli, serviceIds: [svc], date: "2030-05-15", time, extra }),
      );

    it("grava o extra e soma no total: serviço − desconto + extra", async () => {
      const r = await withTenant(T, (tx) =>
        core.insertAppointment(tx, T, {
          clientId: cli,
          serviceIds: [svc],
          date: "2030-05-15",
          time: "09:00",
          discount: { kind: "brl", value: 1000 },
          extra: { cents: 2000, label: "  Hidratação  " },
        }),
      );
      if (!r.ok) throw new Error(r.code);
      expect(await extraRow(r.data.id)).toMatchObject({
        price_cents: 9000,
        discount_cents: 1000,
        extra_cents: 2000,
        extra_label: "Hidratação",
      });
    });

    it("desconto em % é só sobre os serviços; sem descrição fica null", async () => {
      const r = await withTenant(T, (tx) =>
        core.insertAppointment(tx, T, {
          clientId: cli,
          serviceIds: [svc],
          date: "2030-05-15",
          time: "11:00",
          discount: { kind: "pct", value: 10 },
          extra: { cents: 2000, label: "" },
        }),
      );
      if (!r.ok) throw new Error(r.code);
      expect(await extraRow(r.data.id)).toMatchObject({ price_cents: 9200, extra_cents: 2000, extra_label: null });
    });

    it("sem extra fica 0 e o total é o de antes", async () => {
      const r = await bookExtra("13:00", null);
      if (!r.ok) throw new Error(r.code);
      expect(await extraRow(r.data.id)).toMatchObject({ price_cents: 8000, extra_cents: 0, extra_label: null });
    });

    it("trocar o serviço no editar mantém o extra somado", async () => {
      const r = await bookExtra("15:00", { cents: 2000, label: "Hidratação" });
      if (!r.ok) throw new Error(r.code);
      const [{ id: other }] =
        await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Escova',30,5000) returning id`;
      const e = await withTenant(T, (tx) =>
        core.editAppointment(tx, T, r.data.id, { date: "2030-05-15", time: "15:00", serviceId: other }, "skip"),
      );
      expect(e.ok).toBe(true);
      expect(await extraRow(r.data.id)).toMatchObject({ price_cents: 7000, extra_cents: 2000 });
    });

    it("o banco recusa extra negativo e descrição com mais de 60", async () => {
      const r = await bookExtra("17:00", null);
      if (!r.ok) throw new Error(r.code);
      await expect(admin`update appointments set extra_cents = -1 where id = ${r.data.id}`).rejects.toThrow();
      await expect(
        admin`update appointments set extra_label = ${"x".repeat(61)} where id = ${r.data.id}`,
      ).rejects.toThrow();
    });
  });
});
