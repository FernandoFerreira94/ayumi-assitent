// @vitest-environment node
import { eq } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ tenantId: "", role: "owner", professionalId: null as string | null }));
vi.mock("@/lib/tenant", () => ({
  requireTenant: async () => ({ userId: "u-dona", userName: "Dona", ...session }),
}));

/** Erro a lançar na leitura, para o caminho de falha. */
const reading = vi.hoisted(() => ({ error: null as Error | null }));
vi.mock("@/features/appointment-history/store", async (original) => {
  const real = await original<typeof import("@/features/appointment-history/store")>();
  return {
    ...real,
    listEvents: (...args: Parameters<typeof real.listEvents>) =>
      reading.error ? Promise.reject(reading.error) : real.listEvents(...args),
  };
});

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("leitura do histórico do horário (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, other: string, S: string, C: string, ana: string, bia: string;
  let load: typeof import("@/features/appointment-history/actions").loadAppointmentHistory;
  let withTenant: typeof import("@/db/client").withTenant;
  let schema: typeof import("@/db/schema");
  const sfx = Date.now();
  let day = 0;

  const carla = { kind: "staff", userId: `u-carla-${sfx}`, name: "Carla" } as const;

  /** Horário marcado pela Carla, na agenda de `pro`, cada um num dia próprio. */
  const book = async (pro: string) => {
    const startsAt = new Date(Date.UTC(2030, 2, ++day, 13));
    return withTenant(
      T,
      async (tx) => {
        const [a] = await tx
          .insert(schema.appointments)
          .values({
            tenantId: T,
            clientId: C,
            serviceId: S,
            professionalId: pro,
            priceCents: 10000,
            startsAt,
            endsAt: new Date(startsAt.getTime() + 3_600_000),
          })
          .returning({ id: schema.appointments.id });
        return a!.id;
      },
      carla,
    );
  };

  const confirm = (id: string) =>
    withTenant(
      T,
      (tx) => tx.update(schema.appointments).set({ status: "confirmed" }).where(eq(schema.appointments.id, id)),
      carla,
    );

  const view = async (id: string) => {
    const r = await load(id);
    if (!r.ok) throw new Error(r.code);
    return r.data;
  };

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    schema = await import("@/db/schema");
    ({ loadAppointmentHistory: load } = await import("@/features/appointment-history/actions"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await admin`insert into tenants (name, history_since)
      values (${"Salão Leitura " + sfx}, '2026-12-23T12:00:00-03:00') returning id`;
    [{ id: other }] = await admin`insert into tenants (name) values (${"Outro Leitura " + sfx}) returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Lia','+5511900000063') returning id`;
    [{ id: ana }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Ana',0) returning id`;
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
  });
  beforeEach(() => Object.assign(session, { tenantId: T, role: "owner", professionalId: null }));
  afterAll(async () => {
    await admin`delete from tenants where id in (${T}, ${other})`;
    await admin`delete from "user" where id = ${carla.userId}`;
    await admin.end();
  });

  it("do mais novo para o mais antigo, sem nota quando há a linha de criação", async () => {
    const id = await book(ana);
    await confirm(id);
    const v = await view(id);
    expect(v.entries.map((e) => [e.title.split(" para ")[0], e.who])).toEqual([
      ["Confirmado", "Por Carla"],
      ["Marcado", "Por Carla"],
    ]);
    expect(v.noRecordBefore).toBeNull();
  });

  it("sem a linha de criação avisa desde quando há registro, mesmo com outras linhas", async () => {
    const id = await book(ana);
    await confirm(id);
    await admin`delete from appointment_events where appointment_id = ${id} and kind = 'created'`;
    const v = await view(id);
    expect(v.entries.map((e) => e.title)).toEqual(["Confirmado"]);
    expect(v.noRecordBefore).toBe("Sem registro antes de 23/12/2026");
  });

  it("profissional abre só os da própria agenda", async () => {
    const mine = await book(ana);
    const theirs = await book(bia);
    Object.assign(session, { role: "professional", professionalId: ana });
    expect(await load(mine)).toMatchObject({ ok: true });
    expect(await load(theirs)).toEqual({ ok: false, code: "FORBIDDEN" });
  });

  it("de outro salão não existe; id inválido é recusado", async () => {
    const id = await book(ana);
    session.tenantId = other;
    expect(await load(id)).toEqual({ ok: false, code: "NOT_FOUND" });
    session.tenantId = T;
    expect(await load("abc")).toEqual({ ok: false, code: "VALIDATION" });
  });

  it("falha na leitura fica no log só com o tipo e o código", async () => {
    const id = await book(ana);
    const out = vi.spyOn(console, "error").mockImplementation(() => {});
    reading.error = Object.assign(new Error("Lia +5511900000063"), { code: "42501" });
    try {
      expect(await load(id)).toEqual({ ok: false, code: "UNKNOWN" });
      const { time, ...line } = JSON.parse(out.mock.calls[0]![0] as string);
      expect(time).toBeDefined();
      expect(line).toEqual({ level: "error", msg: "appointment_history_load_failed", err: "Error", code: "42501" });
    } finally {
      reading.error = null;
      out.mockRestore();
    }
  });

  it("quem saiu da equipe continua com o nome", async () => {
    await admin`insert into "user" (id, name, email, "emailVerified")
      values (${carla.userId}, 'Carla', ${carla.userId + "@t.test"}, true)`;
    await admin`insert into memberships (user_id, tenant_id) values (${carla.userId}, ${T})`;
    const id = await book(ana);
    await admin`delete from memberships where user_id = ${carla.userId}`;
    await admin`delete from "user" where id = ${carla.userId}`;
    expect((await view(id)).entries.map((e) => e.who)).toEqual(["Por Carla"]);
  });
});
