// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const MIGRATIONS = new URL("../../src/db/migrations/", import.meta.url);
const NOVA = "0082_team_setup.sql";

/** 0082 sobre dados no formato da 0081: recursos já gravados ficam iguais; passo a passo sem marca nenhuma. */
d("migration 0082: passo a passo da equipe (Postgres real)", () => {
  const nome = "assist_mig0082_test";
  let admin: ReturnType<typeof postgres>;
  let db: ReturnType<typeof postgres>;
  let antes: unknown;
  const cols = () =>
    db`select tenant_id, commission_enabled, professional_sees_all_clients, owner_calendar_all, updated_at
       from tenant_features order by tenant_id`;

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

    const [{ id: t1 }] = await db`insert into tenants (name) values ('Um') returning id`;
    await db`insert into tenants (name) values ('Dois')`;
    await db`insert into tenant_features (tenant_id, commission_enabled, owner_calendar_all) values (${t1}, true, false)`;
    antes = await cols();

    const sql = readFileSync(new URL(NOVA, MIGRATIONS), "utf8");
    await db.unsafe(sql);
    await db.unsafe(sql); // idempotente
  });

  afterAll(async () => {
    await db?.end();
    await admin?.unsafe(`drop database if exists ${nome}`);
    await admin?.end();
  });

  it("linha que já existia: nada respondido, visto ou dispensado", async () => {
    const rows = await db`select works_with_team, features_seen_at, team_setup_dismissed_at from tenant_features`;
    expect(rows).toEqual([{ works_with_team: false, features_seen_at: null, team_setup_dismissed_at: null }]);
  });

  it("não muda os recursos gravados nem cria linha para quem não tinha", async () => {
    expect(await cols()).toEqual(antes);
    const [{ n }] = await db`select count(*)::int as n from tenant_features`;
    expect(n).toBe(1);
  });
});
