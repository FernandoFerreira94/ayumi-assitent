// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const MIGRATIONS = new URL("../../src/db/migrations/", import.meta.url);
const NOVA = "0077_owner_professional_link.sql";

/** Donas que se cadastraram depois da 0073 ficaram sem profissional ligada: a 0077 liga à padrão do salão. */
d("migration 0077: dona ligada à profissional padrão (Postgres real)", () => {
  const nome = "assist_mig0077_test";
  let admin: ReturnType<typeof postgres>;
  let db: ReturnType<typeof postgres>;
  const T = { a: "", b: "", c: "", d: "", pA: "", pA2: "", pC: "", pD: "" };

  beforeAll(async () => {
    const u = new URL(url!);
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`drop database if exists ${nome}`);
    await admin.unsafe(`create database ${nome}`);
    u.pathname = `/${nome}`;
    db = postgres(u.toString(), { max: 2, onnotice: () => {} });
    const arquivos = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
    for (const f of arquivos.filter((f) => f < NOVA)) await db.unsafe(readFileSync(new URL(f, MIGRATIONS), "utf8"));

    for (const id of ["dona-a", "dona-b", "dona-c", "bia-c"])
      await db`insert into "user" (id, name, email) values (${id}, ${id}, ${id + "@x.com"})`;
    // D: duas donas sem vínculo; a "z" se cadastrou antes (id maior de propósito: vale a data, não o id)
    await db`insert into "user" (id, name, email, "createdAt") values ('dona-d-z', 'z', 'z@x.com', '2024-01-01')`;
    await db`insert into "user" (id, name, email, "createdAt") values ('dona-d-a', 'a', 'a@x.com', '2025-01-01')`;
    const tenant = async (n: string) => (await db`insert into tenants (name) values (${n}) returning id`)[0]!.id as string;
    T.a = await tenant("A");
    T.b = await tenant("B");
    T.c = await tenant("C");
    T.d = await tenant("D");
    // A: dona sem vínculo, profissional desativada na posição 0 e a ativa depois
    T.pA = (await db`insert into professionals (tenant_id, display_name, position, active) values (${T.a}, 'Velha', 0, false) returning id`)[0]!.id;
    T.pA2 = (await db`insert into professionals (tenant_id, display_name, position) values (${T.a}, 'Ana', 1) returning id`)[0]!.id;
    await db`insert into memberships (user_id, tenant_id, role) values ('dona-a', ${T.a}, 'owner')`;
    // B: dona sem vínculo e salão ainda sem profissional nenhuma
    await db`update tenants set owner_name = 'Bruna' where id = ${T.b}`;
    await db`insert into memberships (user_id, tenant_id, role) values ('dona-b', ${T.b}, 'owner')`;
    // C: a padrão já é de outro login (a Bia): a dona não toma a profissional dela
    T.pC = (await db`insert into professionals (tenant_id, display_name) values (${T.c}, 'Bia') returning id`)[0]!.id;
    await db`insert into memberships (user_id, tenant_id, role) values ('dona-c', ${T.c}, 'owner')`;
    await db`insert into memberships (user_id, tenant_id, role, professional_id) values ('bia-c', ${T.c}, 'professional', ${T.pC})`;

    T.pD = (await db`insert into professionals (tenant_id, display_name) values (${T.d}, 'Dani') returning id`)[0]!.id;
    await db`insert into memberships (user_id, tenant_id, role) values ('dona-d-a', ${T.d}, 'owner')`;
    await db`insert into memberships (user_id, tenant_id, role) values ('dona-d-z', ${T.d}, 'owner')`;

    const sql = readFileSync(new URL(NOVA, MIGRATIONS), "utf8");
    await db.unsafe(sql);
    await db.unsafe(sql); // idempotente
  });

  afterAll(async () => {
    await db?.end();
    await admin?.unsafe(`drop database if exists ${nome}`);
    await admin?.end();
  });

  const link = async (user: string) =>
    (await db`select professional_id from memberships where user_id = ${user}`)[0]!.professional_id as string | null;

  it("liga a dona à profissional padrão (a primeira ativa)", async () => {
    expect(await link("dona-a")).toBe(T.pA2);
  });

  it("salão sem profissional ganha uma com o nome da dona, ligada a ela (só uma, mesmo rodando duas vezes)", async () => {
    const pros = await db`select id, display_name from professionals where tenant_id = ${T.b}`;
    expect(pros).toHaveLength(1);
    expect(pros[0]!.display_name).toBe("Bruna");
    expect(await link("dona-b")).toBe(pros[0]!.id);
  });

  it("não toma a profissional que já é de outro login e não apaga nada", async () => {
    expect(await link("dona-c")).toBeNull();
    expect(await link("bia-c")).toBe(T.pC);
    expect(await db`select 1 from memberships`).toHaveLength(6);
    expect(await db`select 1 from professionals where tenant_id = ${T.a}`).toHaveLength(2);
  });

  it("duas donas sem vínculo: só a mais antiga fica com a profissional (sempre a mesma)", async () => {
    expect(await link("dona-d-z")).toBe(T.pD);
    expect(await link("dona-d-a")).toBeNull();
  });
});
