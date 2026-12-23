// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("tabela wa_usage e provedor gupshup (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string;
  let B: string;

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
  });
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name) values ('Salão A') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Salão B') returning id`;
    await admin`insert into wa_usage (tenant_id, kind, units, franchise, status)
      values (${A}, 'notice', 1, 1200, 'sent'), (${B}, 'marketing', 10, 1200, 'sent')`;
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  /** Roda como o app roda: papel `app_user` com o salão na transação. */
  const asApp = (tenantId: string, fn: (tx: postgres.TransactionSql) => Promise<unknown>) =>
    admin.begin(async (tx) => {
      await tx`select set_config('app.tenant_id', ${tenantId}, true)`;
      await tx`set local role app_user`;
      return fn(tx);
    });

  it("app_user lê só as linhas do próprio salão", async () => {
    const rows = (await asApp(A, (tx) => tx`select tenant_id from wa_usage`)) as { tenant_id: string }[];
    expect(rows.map((r) => r.tenant_id)).toEqual([A]);
  });

  it("app_user não insere nem altera", async () => {
    await expect(
      asApp(A, (tx) => tx`insert into wa_usage (tenant_id, kind, units, franchise, status)
        values (${A}, 'notice', 1, 1200, 'reserved')`),
    ).rejects.toThrow(/permission denied/);
    await expect(asApp(A, (tx) => tx`update wa_usage set status = 'released'`)).rejects.toThrow(/permission denied/);
  });

  it("o salão aceita o provedor gupshup e recusa um desconhecido", async () => {
    await admin`update tenants set whatsapp_provider = 'gupshup' where id = ${A}`;
    await expect(admin`update tenants set whatsapp_provider = 'outro' where id = ${A}`).rejects.toThrow(
      /tenants_whatsapp_provider_check/,
    );
  });
});
