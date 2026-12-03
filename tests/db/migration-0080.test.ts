// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const MIGRATIONS = new URL("../../src/db/migrations/", import.meta.url);
const NOVA = "0080_professional_terms.sql";

/** 0080 sobre dados no formato da 0079: profissionais existentes ficam funcionárias, sem comissão, dinheiro no salão. */
d("migration 0080: vínculo das profissionais (Postgres real)", () => {
  const nome = "assist_mig0080_test";
  let admin: ReturnType<typeof postgres>;
  let db: ReturnType<typeof postgres>;
  let antes: unknown[];
  const cols = () =>
    db`select id, tenant_id, display_name, color, active, position, calendar_token_hash, created_at from professionals order by id`;

  beforeAll(async () => {
    const u = new URL(url!);
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${nome}`);
    await admin.unsafe(`create database ${nome}`);
    u.pathname = `/${nome}`;
    db = postgres(u.toString(), { max: 2, onnotice: () => {} });
    const arquivos = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
    for (const f of arquivos.filter((f) => f < NOVA)) await db.unsafe(readFileSync(new URL(f, MIGRATIONS), "utf8"));

    const [{ id: t1 }] = await db`insert into tenants (name) values ('Um') returning id`;
    const [{ id: t2 }] = await db`insert into tenants (name) values ('Dois') returning id`;
    await db`insert into professionals (tenant_id, display_name, position, color) values (${t1}, 'Ana', 0, 'rosa')`;
    await db`insert into professionals (tenant_id, display_name, position) values (${t1}, 'Bia', 1)`;
    await db`insert into professionals (tenant_id, display_name, position, active) values (${t2}, 'Carla', 0, false)`;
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

  it("quem já existe fica funcionária, sem comissão, com o dinheiro no salão e o vínculo nunca salvo", async () => {
    const rows = await db`select bond, commission_pct, salon_pct, salary_cents, rent_cents, rent_period, payout_to, terms_saved_at
      from professionals`;
    expect(rows).toHaveLength(3);
    for (const r of rows)
      expect(r).toEqual({
        bond: "employee",
        commission_pct: null,
        salon_pct: null,
        salary_cents: null,
        rent_cents: null,
        rent_period: null,
        payout_to: "salon",
        terms_saved_at: null,
      });
  });

  it("não muda o resto das linhas", async () => {
    expect(await cols()).toEqual(antes);
  });

  it("os checks recusam valor fora da regra", async () => {
    await expect(db`update professionals set bond = 'outro'`).rejects.toThrow();
    await expect(db`update professionals set commission_pct = 100.5`).rejects.toThrow();
    await expect(db`update professionals set salon_pct = -1`).rejects.toThrow();
    await expect(db`update professionals set rent_cents = -1`).rejects.toThrow();
    await expect(db`update professionals set rent_period = 'ano'`).rejects.toThrow();
    await expect(db`update professionals set payout_to = 'banco'`).rejects.toThrow();
    await db`update professionals set commission_pct = 33.33 where display_name = 'Ana'`;
    const [{ commission_pct }] = await db`select commission_pct from professionals where display_name = 'Ana'`;
    expect(commission_pct).toBe("33.33");
  });
});
