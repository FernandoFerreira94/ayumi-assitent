// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const MIGRATIONS = new URL("../../src/db/migrations/", import.meta.url);
const NOVA = "0137_service_professionals.sql";

/** 0137: serviço antigo continua sendo de todas; quem faz fica em tabela própria, isolada por salão. */
d("migration 0137: serviços por profissional (Postgres real)", () => {
  const nome = "assist_mig0137_test";
  let admin: ReturnType<typeof postgres>;
  let db: ReturnType<typeof postgres>;
  let t1: string;
  let t2: string;
  let servico: string;
  let pro: string;

  beforeAll(async () => {
    const u = new URL(url!);
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${nome}`);
    await admin.unsafe(`create database ${nome}`);
    u.pathname = `/${nome}`;
    db = postgres(u.toString(), { max: 2, onnotice: () => {} });
    const arquivos = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
    for (const f of arquivos.filter((f) => f < NOVA)) await db.unsafe(readFileSync(new URL(f, MIGRATIONS), "utf8"));

    [{ id: t1 }] = await db`insert into tenants (name) values ('Um') returning id`;
    [{ id: t2 }] = await db`insert into tenants (name) values ('Dois') returning id`;
    [{ id: pro }] = await db`insert into professionals (tenant_id, display_name) values (${t1}, 'Ana') returning id`;
    [{ id: servico }] = await db`insert into services (tenant_id, name, duration_min, price_cents)
      values (${t1}, 'Corte', 30, 4000) returning id`;

    await db.unsafe(readFileSync(new URL(NOVA, MIGRATIONS), "utf8"));
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await admin?.unsafe(`drop database if exists ${nome}`);
    await admin?.end();
  });

  /** Roda como o app: papel app_user com o salão da requisição. */
  const comoSalao = <T>(tenant: string, run: (tx: postgres.TransactionSql) => Promise<T>) =>
    db.begin(async (tx) => {
      await tx.unsafe("set local role app_user");
      await tx`select set_config('app.tenant_id', ${tenant}, true)`;
      return run(tx);
    });

  it("serviço que já existe fica de todas e sem dona", async () => {
    const [row] = await db`select assign_all, owner_professional_id from services where id = ${servico}`;
    expect(row).toEqual({ assign_all: true, owner_professional_id: null });
  });

  it("um salão não lê nem grava as ligações do outro", async () => {
    await comoSalao(t1, (tx) => tx`insert into service_professionals (tenant_id, service_id, professional_id)
      values (${t1}, ${servico}, ${pro})`);
    expect(await comoSalao(t1, (tx) => tx`select * from service_professionals`)).toHaveLength(1);
    expect(await comoSalao(t2, (tx) => tx`select * from service_professionals`)).toHaveLength(0);
    await expect(
      comoSalao(t2, (tx) => tx`insert into service_professionals (tenant_id, service_id, professional_id)
        values (${t1}, ${servico}, ${pro})`),
    ).rejects.toThrow();
  });

  it("os checks recusam preço ou tempo fora da regra", async () => {
    await expect(db`update service_professionals set duration_min = 20`).rejects.toThrow();
    await expect(db`update service_professionals set duration_min = 495`).rejects.toThrow();
    await expect(db`update service_professionals set price_cents = -1`).rejects.toThrow();
    await db`update service_professionals set price_cents = 0, duration_min = 45`;
  });

  it("a profissional dona de um serviço não pode ser apagada", async () => {
    const [{ id: dona }] = await db`insert into professionals (tenant_id, display_name) values (${t1}, 'Carla') returning id`;
    await db`update services set owner_professional_id = ${dona} where id = ${servico}`;
    await expect(db`delete from professionals where id = ${dona}`).rejects.toThrow();
  });
});
