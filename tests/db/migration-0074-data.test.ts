// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const MIGRATIONS = new URL("../../src/db/migrations/", import.meta.url);
const NOVA = "0074_professional_schedule.sql";

/**
 * 0074 sobre dados que já existem (banco descartável): aplica até a 0073, semeia atendimentos (com um cancelado
 * sobreposto a um vivo), expediente, listas de vagas com o mesmo nome em dois salões, um bloqueio e um salão criado
 * depois da 0073 (sem profissional). Depois aplica a 0074 e confere o backfill, sem perder linha.
 */
d("migration 0074 sobre dados existentes (Postgres real)", () => {
  const nome = "assist_mig0074_data_test";
  let admin: ReturnType<typeof postgres>;
  let db: ReturnType<typeof postgres>;
  const T = { a: "", b: "", c: "" };
  const before: Record<string, number> = {};
  const TABLES = ["appointments", "working_hours", "slot_lists", "blocks"] as const;

  beforeAll(async () => {
    const u = new URL(url!);
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${nome}`);
    await admin.unsafe(`create database ${nome}`);
    u.pathname = `/${nome}`;
    db = postgres(u.toString(), { max: 1, onnotice: () => {} });
    const arquivos = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
    const tenant = async (n: string, owner: string | null) =>
      (await db`insert into tenants (name, owner_name) values (${n}, ${owner}) returning id`)[0]!.id as string;
    for (const f of arquivos.filter((f) => f < "0073")) await db.unsafe(readFileSync(new URL(f, MIGRATIONS), "utf8"));
    T.a = await tenant("Salão A", "Ana");
    T.b = await tenant("Salão B", null);
    await db.unsafe(readFileSync(new URL("0073_professionals.sql", MIGRATIONS), "utf8"));
    // Salão criado depois da 0073: ainda sem profissional
    T.c = await tenant("Salão C", "Cris");

    for (const t of [T.a, T.b, T.c]) {
      const [{ id: svc }] = await db`insert into services (tenant_id,name,duration_min,price_cents) values (${t},'Corte',60,8000) returning id`;
      const [{ id: cli }] = await db`insert into clients (tenant_id,name,phone_e164) values (${t},'Cli',${"+55119" + t.replace(/\D/g, "").slice(0, 8)}) returning id`;
      const at = (h: number) => new Date(Date.UTC(2030, 0, 10, h));
      await db`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
        values (${t},${cli},${svc},${at(13)},${at(14)},8000,'confirmed')`;
      // cancelado no mesmo horário do vivo (a restrição nova ignora cancelados)
      await db`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
        values (${t},${cli},${svc},${at(13)},${at(14)},8000,'cancelled')`;
      await db`insert into working_hours (tenant_id, weekday, opens, closes) values (${t}, 1, '09:00', '18:00')`;
      await db`insert into slot_lists (tenant_id, name, config) values (${t}, 'Semana', '{}'::jsonb)`;
      await db`insert into blocks (tenant_id, starts_at, ends_at, reason) values (${t}, ${at(18)}, ${at(19)}, 'Feriado')`;
    }
    for (const t of TABLES) before[t] = (await db.unsafe(`select count(*)::int as n from ${t}`))[0]!.n;
    await db.unsafe(readFileSync(new URL(NOVA, MIGRATIONS), "utf8"));
  });

  afterAll(async () => {
    await db?.end();
    await admin?.unsafe(`drop database if exists ${nome}`);
    await admin?.end();
  });

  it("nenhuma linha se perde", async () => {
    for (const t of TABLES) expect((await db.unsafe(`select count(*)::int as n from ${t}`))[0]!.n).toBe(before[t]);
  });

  it("todo salão tem uma profissional; o criado depois da 0073 ganha uma com o nome da dona", async () => {
    const rows = await db`select tenant_id, display_name from professionals order by display_name`;
    expect(rows.map((r) => r.tenant_id).sort()).toEqual([T.a, T.b, T.c].sort());
    expect(rows.find((r) => r.tenant_id === T.c)!.display_name).toBe("Cris");
  });

  it("atendimentos, expediente e listas ficam com a profissional do próprio salão; bloqueio fica do salão todo", async () => {
    for (const t of ["appointments", "working_hours", "slot_lists"]) {
      const wrong = await db.unsafe(
        `select count(*)::int as n from ${t} x left join professionals p on p.id = x.professional_id
         where p.id is null or p.tenant_id <> x.tenant_id`,
      );
      expect(wrong[0]!.n).toBe(0);
    }
    expect((await db`select count(*)::int as n from blocks where professional_id is not null`)[0]!.n).toBe(0);
  });

  it("lista com o mesmo nome em dois salões continua; a mesma profissional não repete o nome", async () => {
    expect((await db`select count(*)::int as n from slot_lists where name = 'Semana'`)[0]!.n).toBe(3);
    const [p] = await db`select id from professionals where tenant_id = ${T.a}`;
    await expect(
      db`insert into slot_lists (tenant_id, professional_id, name, config) values (${T.a}, ${p!.id}, 'Semana', '{}'::jsonb)`,
    ).rejects.toMatchObject({ code: "23505" });
  });
});
