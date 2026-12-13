// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const MIGRATIONS = new URL("../../src/db/migrations/", import.meta.url);
const NOVA = "0143_professional_profile.sql";

/** 0143 sobre dados anteriores: colunas novas, telefone único entre ativos, backfill de quem já tem login. */
d("migration 0143: perfil do profissional (Postgres real)", () => {
  const nome = "assist_mig0143_test";
  let admin: ReturnType<typeof postgres>;
  let db: ReturnType<typeof postgres>;
  let tenant: string;
  let comLogin: string;
  let semLogin: string;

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

    [{ id: tenant }] = await db`insert into tenants (name) values ('Um') returning id`;
    [{ id: comLogin }] = await db`insert into professionals (tenant_id, display_name) values (${tenant}, 'Bia') returning id`;
    [{ id: semLogin }] = await db`insert into professionals (tenant_id, display_name) values (${tenant}, 'Lu') returning id`;
    await db`insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
             values ('u1', 'Bia', 'bia@x.com', true, now(), now())`;
    await db`insert into memberships (user_id, tenant_id, role, professional_id)
             values ('u1', ${tenant}, 'professional', ${comLogin})`;

    const sql = readFileSync(new URL(NOVA, MIGRATIONS), "utf8");
    await db.unsafe(sql);
    await db.unsafe(sql); // idempotente
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await admin?.unsafe(`drop database if exists ${nome}`);
    await admin?.end();
  });

  it("backfill: quem tem login já está configurado, quem não tem segue sem marca", async () => {
    const rows = await db`select id, setup_done_at from professionals`;
    expect(rows.find((r) => r.id === comLogin)?.setup_done_at).not.toBeNull();
    expect(rows.find((r) => r.id === semLogin)?.setup_done_at).toBeNull();
  });

  it("telefone único entre ativos; inativo pode repetir", async () => {
    await db`update professionals set phone_e164 = '+5512981234567' where id = ${comLogin}`;
    await expect(
      db`update professionals set phone_e164 = '+5512981234567' where id = ${semLogin}`,
    ).rejects.toMatchObject({ code: "23505" });
    await db`update professionals set active = false where id = ${semLogin}`;
    await db`update professionals set phone_e164 = '+5512981234567' where id = ${semLogin}`;
  });

  it("a prévia do convite devolve e-mail, profissão e vínculo", async () => {
    await db`update professionals set profession = 'Manicure', bond = 'partner' where id = ${semLogin}`;
    await db`insert into team_invites (tenant_id, token_hash, role, professional_id, email, expires_at)
             values (${tenant}, 'h1', 'professional', ${semLogin}, 'lu@x.com', now() + interval '7 days')`;
    const rows = await db`select * from team_invite_preview('h1')`;
    expect(rows[0]).toMatchObject({ state: "valid", email: "lu@x.com", profession: "Manicure", bond: "partner" });
  });
});
