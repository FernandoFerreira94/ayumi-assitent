// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const MIGRATIONS = new URL("../../src/db/migrations/", import.meta.url);
const NOVA = "0138_offer_scope.sql";

/** 0138 sobre um salão no formato anterior: o que já existe continua "Salão todo" (null). */
d("migration 0138: escopo por profissional (Postgres real)", () => {
  const nome = "assist_mig0138_test";
  let admin: ReturnType<typeof postgres>;
  let db: ReturnType<typeof postgres>;
  let tenant: string, outro: string, bia: string, deFora: string, modelo: string;

  beforeAll(async () => {
    const u = new URL(url!);
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${nome}`);
    await admin.unsafe(`create database ${nome}`);
    u.pathname = `/${nome}`;
    db = postgres(u.toString(), { max: 2, onnotice: () => {} });
    const arquivos = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
    for (const f of arquivos.filter((f) => f < NOVA)) await db.unsafe(readFileSync(new URL(f, MIGRATIONS), "utf8"));

    tenant = (await db`insert into tenants (name) values ('Salão') returning id`)[0]!.id as string;
    outro = (await db`insert into tenants (name) values ('Outro') returning id`)[0]!.id as string;
    bia = (await db`insert into professionals (tenant_id, display_name) values (${tenant}, 'Bia') returning id`)[0]!
      .id as string;
    deFora = (await db`insert into professionals (tenant_id, display_name) values (${outro}, 'Fora') returning id`)[0]!
      .id as string;
    const svc = (
      await db`insert into services (tenant_id, name, duration_min, price_cents) values (${tenant}, 'Corte', 30, 5000) returning id`
    )[0]!.id as string;
    modelo = (
      await db`insert into package_templates (tenant_id, kind, name, service_id, service_ids, sessions_total, price_cents)
        values (${tenant}, 'sessions', '4 cortes', ${svc}, ${[svc]}, 4, 18000) returning id`
    )[0]!.id as string;

    const sql = readFileSync(new URL(NOVA, MIGRATIONS), "utf8");
    await db.unsafe(sql);
    await db.unsafe(sql); // idempotente
  });

  afterAll(async () => {
    await db?.end();
    await admin?.unsafe(`drop database if exists ${nome}`);
    await admin?.end();
  });

  it("modelo antigo continua do salão todo; a chave nasce sem ter sido mexida", async () => {
    const [t] = await db`select professional_ids, created_by_professional_id from package_templates where id = ${modelo}`;
    expect(t).toEqual({ professional_ids: null, created_by_professional_id: null });
    const [p] = await db`select can_own_offers from professionals where id = ${bia}`;
    expect(p!.can_own_offers).toBeNull();
  });

  it("quem criou só pode ser profissional do mesmo salão", async () => {
    await expect(
      db`update package_templates set created_by_professional_id = ${deFora} where id = ${modelo}`,
    ).rejects.toThrow();
    await db`update package_templates set created_by_professional_id = ${bia} where id = ${modelo}`;
  });

  it("o app pode mudar o escopo nas três tabelas", async () => {
    for (const t of ["package_templates", "promotions", "client_packages"]) {
      const [r] = await db`select has_column_privilege('app_user', ${t}, 'professional_ids', 'UPDATE') as ok`;
      expect([t, r!.ok]).toEqual([t, true]);
    }
  });
});
