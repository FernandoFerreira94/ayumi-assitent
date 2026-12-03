// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const MIGRATIONS = new URL("../../src/db/migrations/", import.meta.url);
const NOVA = "0081_google_event_links.sql";
const ROLE = "assist_mig0081_sem_super";

/** 0081 sobre dados no formato da 0080: os eventos que já existem ficam em appointments.google_event_id. */
d("migration 0081: calendário do salão (Postgres real)", () => {
  const nome = "assist_mig0081_test";
  let admin: ReturnType<typeof postgres>;
  let db: ReturnType<typeof postgres>;
  let T: string, U: string, V: string, W: string, appt: string, apptU: string, apptBia: string, apptDonaV: string, apptW: string;
  let antes: unknown;
  let semPermissao: string | null = null;
  let tabelaDepoisDaFalha: unknown = "não rodou";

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
    // Quem tem o evento antigo no Google: a conta da profissional do atendimento (login ligado a ela) ou, sem
    // login ligado, a da dona. Salão T: a dona tem Google e o atendimento é da profissional padrão (a dela).
    // Salão V: a Bia tem login com Google e o atendimento é dela. Salão W: ninguém tem Google.
    const user = async (id: string) => {
      await db`insert into "user" (id, name, email) values (${id}, ${id}, ${id + "@x.com"})`;
      await db`insert into account (id, "accountId", "providerId", "userId") values (${"acc-" + id}, ${"g-" + id}, 'google', ${id})`;
    };
    await user("dona-t");
    const [{ id: pT }] = await db`insert into professionals (tenant_id, display_name, position) values (${T}, 'Dona', 0) returning id`;
    await db`update appointments set professional_id = ${pT} where id = ${appt}`;
    await db`insert into memberships (user_id, tenant_id, role) values ('dona-t', ${T}, 'owner')`;
    [{ id: V }] = await db`insert into tenants (name) values ('V') returning id`;
    await user("dona-v");
    await user("bia-v");
    const [{ id: pDona }] = await db`insert into professionals (tenant_id, display_name, position) values (${V}, 'Dona', 0) returning id`;
    const [{ id: pBia }] = await db`insert into professionals (tenant_id, display_name, position) values (${V}, 'Bia', 1) returning id`;
    await db`insert into memberships (user_id, tenant_id, role, professional_id) values ('dona-v', ${V}, 'owner', ${pDona}), ('bia-v', ${V}, 'professional', ${pBia})`;
    apptBia = await seed(V, "ev-bia");
    await db`update appointments set professional_id = ${pBia} where id = ${apptBia}`;
    apptDonaV = await seed(V, "ev-dona-v");
    await db`update appointments set professional_id = ${pDona} where id = ${apptDonaV}`;
    // Profissional sem login: o evento foi para o Google da dona (como o caminho antigo resolvia? não: sem login,
    // o caminho antigo não sincronizava). Sem conta: fica sem vínculo.
    [{ id: W }] = await db`insert into tenants (name) values ('W') returning id`;
    apptW = await seed(W, "ev-sem-conta");
    await db`insert into tenant_features (tenant_id, commission_enabled) values (${T}, true)`;
    antes = await db`select id, google_event_id, professional_id from appointments order by id`;

    const sql = readFileSync(new URL(NOVA, MIGRATIONS), "utf8");
    // Sem superusuário nem BYPASSRLS a carga dos vínculos não enxerga appointments (FORCE RLS) e inseriria 0
    // linhas calada: a 0081 tem que falhar alto, antes de mexer em qualquer coisa
    await admin.unsafe(`do $$ begin if not exists (select 1 from pg_roles where rolname = '${ROLE}') then
      create role ${ROLE} nosuperuser nobypassrls; end if; end $$`);
    semPermissao = await db
      .begin(async (tx) => {
        await tx.unsafe(`set local role ${ROLE}`);
        await tx.unsafe(sql);
      })
      .then(
        () => null,
        (e: Error) => e.message,
      );
    tabelaDepoisDaFalha = (await db`select to_regclass('google_event_links') as t`)[0]!.t;
    await db.unsafe(sql);
    await db.unsafe(sql); // idempotente
  });

  afterAll(async () => {
    await db?.end();
    await admin?.unsafe(`drop database if exists ${nome}`);
    await admin?.unsafe(`drop role if exists ${ROLE}`);
    await admin?.end();
  });

  it("sem superusuário nem BYPASSRLS: falha alto e não muda nada; como superusuário roda normal", async () => {
    expect(semPermissao).toContain("migration 0081 precisa rodar como superusuário ou BYPASSRLS");
    expect(tabelaDepoisDaFalha).toBeNull();
  });

  it("os eventos que já existem continuam em appointments.google_event_id", async () => {
    expect(await db`select id, google_event_id, professional_id from appointments order by id`).toEqual(antes);
  });

  it("cada evento que já existe fica registrado na conta Google que o tem (da profissional ou da dona)", async () => {
    const links = await db`select appointment_id as a, account_user_id as u, event_id as e from google_event_links order by event_id`;
    expect(links).toEqual(
      [
        { a: appt, u: "dona-t", e: "ev-antigo" },
        { a: apptBia, u: "bia-v", e: "ev-bia" },
        { a: apptDonaV, u: "dona-v", e: "ev-dona-v" },
      ].sort((x, y) => x.e.localeCompare(y.e)),
    );
    // sem conta Google nenhuma: sem vínculo (e nada some)
    expect((await db`select count(*)::int as n from google_event_links where appointment_id = ${apptW}`)[0]!.n).toBe(0);
  });

  it("calendário do salão nasce ligado e não mexe no resto dos recursos", async () => {
    expect(await db`select commission_enabled, owner_calendar_all from tenant_features where tenant_id = ${T}`).toEqual(
      [{ commission_enabled: true, owner_calendar_all: true }],
    );
  });

  it("RLS: cada salão só vê os vínculos dos próprios atendimentos", async () => {
    await db`insert into "user" (id, name, email) values ('u1', 'u1', 'u1@x.com') on conflict do nothing`;
    await db`insert into google_event_links (appointment_id, account_user_id, event_id) values (${appt}, 'u1', 'e1'), (${apptU}, 'u1', 'e2')`;
    const seen = await db.begin(async (tx) => {
      await tx`select set_config('app.tenant_id', ${T}, true)`;
      await tx`set local role app_user`;
      return tx`select event_id from google_event_links where account_user_id = 'u1'`;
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
