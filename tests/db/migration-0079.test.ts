// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const MIGRATIONS = new URL("../../src/db/migrations/", import.meta.url);
const NOVA = "0079_tenant_features.sql";

/** 0079 sobre dados no formato da 0077: plano do salão, recursos e quem criou a cliente, sem mexer no resto. */
d("migration 0079: recursos, plano e quem criou a cliente (Postgres real)", () => {
  const nome = "assist_mig0079_test";
  let admin: ReturnType<typeof postgres>;
  let db: ReturnType<typeof postgres>;
  let solo: string, equipe: string, inativa: string;
  let antes: { tenants: unknown[]; clients: unknown[]; professionals: unknown[] };

  const snapshot = async () => ({
    tenants: await db`select id, name, owner_name, created_at from tenants order by id`,
    clients: await db`select id, tenant_id, name, phone_e164, created_at from clients order by id`,
    professionals: await db`select id, tenant_id, display_name, active, position from professionals order by id`,
  });

  beforeAll(async () => {
    const u = new URL(url!);
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${nome}`);
    await admin.unsafe(`create database ${nome}`);
    u.pathname = `/${nome}`;
    db = postgres(u.toString(), { max: 2, onnotice: () => {} });
    const arquivos = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
    for (const f of arquivos.filter((f) => f < NOVA)) await db.unsafe(readFileSync(new URL(f, MIGRATIONS), "utf8"));

    const tenant = async (n: string) => (await db`insert into tenants (name) values (${n}) returning id`)[0]!.id as string;
    solo = await tenant("Só a dona");
    equipe = await tenant("Com equipe");
    inativa = await tenant("Uma ativa e uma desativada");
    await db`insert into professionals (tenant_id, display_name, position) values (${solo}, 'Yumi', 0)`;
    await db`insert into professionals (tenant_id, display_name, position) values (${equipe}, 'Ana', 0)`;
    await db`insert into professionals (tenant_id, display_name, position) values (${equipe}, 'Bia', 1)`;
    await db`insert into professionals (tenant_id, display_name, position) values (${inativa}, 'Carla', 0)`;
    await db`insert into professionals (tenant_id, display_name, position, active) values (${inativa}, 'Dani', 1, false)`;
    for (const [t, n, p] of [
      [solo, "Maria", "+5511900000001"],
      [solo, "Joana", "+5511900000002"],
      [equipe, "Paula", "+5511900000003"],
    ] as const)
      await db`insert into clients (tenant_id, name, phone_e164) values (${t}, ${n}, ${p})`;
    antes = await snapshot();

    const sql = readFileSync(new URL(NOVA, MIGRATIONS), "utf8");
    await db.unsafe(sql);
    await db.unsafe(sql); // idempotente
  });

  afterAll(async () => {
    await db?.end();
    await admin?.unsafe(`drop database if exists ${nome}`);
    await admin?.end();
  });

  const planOf = async (id: string) => (await db`select plan from tenants where id = ${id}`)[0]!.plan as string;

  it("todo salão fica individual; o que já tem 2+ profissionais ativas vira empresa", async () => {
    expect(await planOf(solo)).toBe("individual");
    expect(await planOf(inativa)).toBe("individual");
    expect(await planOf(equipe)).toBe("empresa");
    const [{ n }] = await db`select count(*)::int as n from tenants where addon_agenda_automatica`;
    expect(n).toBe(0);
  });

  it("nenhuma linha muda além disso; created_by_professional_id fica null", async () => {
    expect(await snapshot()).toEqual(antes);
    const [{ n }] = await db`select count(*)::int as n from clients where created_by_professional_id is not null`;
    expect(n).toBe(0);
  });

  it("tenant_features nasce vazia (padrões no código) e com RLS por salão", async () => {
    const [{ n }] = await db`select count(*)::int as n from tenant_features`;
    expect(n).toBe(0);
    const [rls] = await db`select relrowsecurity, relforcerowsecurity from pg_class where relname = 'tenant_features'`;
    expect(rls).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
  });

  it("plano só aceita individual ou empresa", async () => {
    await expect(db`update tenants set plan = 'outro' where id = ${solo}`).rejects.toThrow();
  });
});
