// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const SEM_PERMISSAO = { code: "42501" };
const REPETIDO = { code: "23505" };

d("Gupshup: tabelas e RLS (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let A = "";
  let B = "";

  /** Mesmo caminho do `withTenant`, sem o drizzle, para o erro chegar com o código do Postgres. */
  const asApp = <T>(tenant: string, fn: (tx: postgres.TransactionSql) => Promise<T>) =>
    db.begin(async (tx) => {
      await tx`select set_config('app.tenant_id', ${tenant}, true)`;
      await tx`set local role app_user`;
      return fn(tx);
    });

  const account = (tenant: string, appId: string, phoneId: string) =>
    db`insert into whatsapp_gupshup_accounts (tenant_id, app_id, phone_number_id, webhook_secret)
      values (${tenant}, ${appId}, ${phoneId}, 'enc')`;

  beforeAll(() => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
  });
  beforeEach(async () => {
    await db`truncate tenants cascade`;
    [{ id: A }] = await db`insert into tenants (name, whatsapp_provider) values ('Salão A', 'gupshup') returning id`;
    [{ id: B }] = await db`insert into tenants (name, whatsapp_provider) values ('Salão B', 'gupshup') returning id`;
    await account(B, "app-b", "222222");
    await db`insert into whatsapp_gupshup_ids (tenant_id, wamid, gs_id) values (${B}, 'wamid.b', 'gs-b')`;
  });
  afterAll(async () => {
    await db`truncate tenants cascade`;
    await db.end();
  });

  it("o salão A não lê, não grava e não altera a conta nem os ids do salão B", async () => {
    expect(await asApp(A, (tx) => tx`select 1 from whatsapp_gupshup_accounts`)).toHaveLength(0);
    expect(await asApp(A, (tx) => tx`select 1 from whatsapp_gupshup_ids`)).toHaveLength(0);
    expect(await asApp(A, (tx) => tx`update whatsapp_gupshup_accounts set quality = 'x' returning 1`)).toHaveLength(0);
    await expect(
      asApp(A, (tx) => tx`insert into whatsapp_gupshup_ids (tenant_id, wamid, gs_id) values (${B}, 'w', 'g')`),
    ).rejects.toMatchObject(SEM_PERMISSAO);
    await expect(
      asApp(A, (tx) => tx`insert into whatsapp_gupshup_accounts (tenant_id, app_id, phone_number_id, webhook_secret)
        values (${B}, 'app-x', '999999', 'enc')`),
    ).rejects.toMatchObject(SEM_PERMISSAO);
    expect(await asApp(B, (tx) => tx`select app_id from whatsapp_gupshup_accounts`)).toEqual([{ app_id: "app-b" }]);
  });

  it("app_id e phone_number_id repetidos são recusados", async () => {
    await expect(account(A, "app-b", "111111")).rejects.toMatchObject(REPETIDO);
    await expect(account(A, "app-a", "222222")).rejects.toMatchObject(REPETIDO);
  });

  it("RLS ligada e forçada nas duas", async () => {
    const rows = await db`select relname, relrowsecurity, relforcerowsecurity from pg_class
      where relname in ('whatsapp_gupshup_accounts', 'whatsapp_gupshup_ids') order by relname`;
    expect(rows).toEqual([
      { relname: "whatsapp_gupshup_accounts", relrowsecurity: true, relforcerowsecurity: true },
      { relname: "whatsapp_gupshup_ids", relrowsecurity: true, relforcerowsecurity: true },
    ]);
  });
});
