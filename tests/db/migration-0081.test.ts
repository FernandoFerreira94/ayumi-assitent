// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const MIGRATIONS = new URL("../../src/db/migrations/", import.meta.url);
const NOVA = "0081_google_event_links.sql";

/** 0081 sobre dados no formato da 0080: os eventos que já existem ficam em appointments.google_event_id. */
d("migration 0081: calendário do salão (Postgres real)", () => {
  const nome = "assist_mig0081_test";
  let admin: ReturnType<typeof postgres>;
  let db: ReturnType<typeof postgres>;
  let T: string, U: string, appt: string, apptU: string;
  let antes: unknown;

  beforeAll(async () => {
    const u = new URL(url!);
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${nome}`);
    await admin.unsafe(`create database ${nome}`);
    u.pathname = `/${nome}`;
    db = postgres(u.toString(), { max: 2, onnotice: () => {} });
    const arquivos = readdirSync(MIGRATIONS)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const f of arquivos.filter((f) => f < NOVA)) await db.unsafe(readFileSync(new URL(f, MIGRATIONS), "utf8"));

    [{ id: T }] = await db`insert into tenants (name) values ('A') returning id`;
    [{ id: U }] = await db`insert into tenants (name) values ('B') returning id`;
    const seed = async (t: string, ev: string | null) => {
      const [{ id: s }] =
        await db`insert into services (tenant_id,name,duration_min,price_cents) values (${t},'Corte',60,8000) returning id`;
      const [{ id: c }] = await db`insert into clients (tenant_id,name) values (${t},'Cli') returning id`;
      const [{ id }] =
        await db`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status, google_event_id)
        values (${t}, ${c}, ${s}, now(), now() + interval '1 hour', 8000, 'confirmed', ${ev}) returning id`;
      return id as string;
    };
    appt = await seed(T, "ev-antigo");
    apptU = await seed(U, null);
    await db`insert into tenant_features (tenant_id, commission_enabled) values (${T}, true)`;
    antes = await db`select id, google_event_id, professional_id from appointments order by id`;

    const sql = readFileSync(new URL(NOVA, MIGRATIONS), "utf8");
    await db.unsafe(sql);
    await db.unsafe(sql); // idempotente
  });

  afterAll(async () => {
    await db?.end();
    await admin?.unsafe(`drop database if exists ${nome}`);
    await admin?.end();
  });

  it("os eventos que já existem continuam em appointments.google_event_id; a tabela nova nasce vazia", async () => {
    expect(await db`select id, google_event_id, professional_id from appointments order by id`).toEqual(antes);
    expect((await db`select count(*)::int as n from google_event_links`)[0]!.n).toBe(0);
  });

  it("calendário do salão nasce ligado e não mexe no resto dos recursos", async () => {
    expect(await db`select commission_enabled, owner_calendar_all from tenant_features where tenant_id = ${T}`).toEqual(
      [{ commission_enabled: true, owner_calendar_all: true }],
    );
  });

  it("RLS: cada salão só vê os vínculos dos próprios atendimentos", async () => {
    await db`insert into "user" (id, name, email) values ('u1', 'u1', 'u1@x.com')`;
    await db`insert into google_event_links (appointment_id, account_user_id, event_id) values (${appt}, 'u1', 'e1'), (${apptU}, 'u1', 'e2')`;
    const seen = await db.begin(async (tx) => {
      await tx`select set_config('app.tenant_id', ${T}, true)`;
      await tx`set local role app_user`;
      return tx`select event_id from google_event_links`;
    });
    expect(seen.map((r) => r.event_id)).toEqual(["e1"]);
    await expect(
      db.begin(async (tx) => {
        await tx`select set_config('app.tenant_id', ${T}, true)`;
        await tx`set local role app_user`;
        await tx`insert into google_event_links (appointment_id, account_user_id, event_id) values (${apptU}, 'u1', 'x')`;
      }),
    ).rejects.toThrow();
  });
});
