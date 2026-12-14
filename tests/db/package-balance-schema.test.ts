// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("restante do pacote (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let tenant: string, clientId: string, pkgId: string;
  let n = 0;

  const charge = (kind: string) =>
    admin`insert into payments_online (tenant_id, client_package_id, client_id, amount_cents, kind, link_token_hash, expires_at)
      values (${tenant}, ${pkgId}, ${clientId}, 5000, ${kind}, ${`pkgbal-${++n}`}, now() + interval '1 day')`;

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    [{ id: tenant }] = await admin`insert into tenants (name) values ('Estúdio Restante Pacote') returning id`;
    [{ id: clientId }] =
      await admin`insert into clients (tenant_id, name) values (${tenant}, 'Cliente Restante') returning id`;
    const [svc] =
      await admin`insert into services (tenant_id, name, duration_min, price_cents) values (${tenant}, 'Limpeza', 60, 10000) returning id`;
    [{ id: pkgId }] =
      await admin`insert into client_packages (tenant_id, client_id, name, service_id, service_ids, sessions_total, price_cents, sold_on)
      values (${tenant}, ${clientId}, 'Pacote 4', ${svc.id}, ${[svc.id]}::uuid[], 4, 40000, '2031-01-10') returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${tenant}`;
    await admin.end();
  });

  it("aceita kind package_balance e colunas novas", async () => {
    await expect(charge("package_balance")).resolves.toBeDefined();
    await expect(charge("outro")).rejects.toThrow(/payments_online_kind_check/);
    const [row] = await admin`select balance_cents, balance_link_at, balance_link_sent_at from client_packages where id = ${pkgId}`;
    expect(row.balance_cents).toBeNull();
    expect(row.balance_link_at).toBeNull();
    expect(row.balance_link_sent_at).toBeNull();
  });

  it("cria o índice parcial client_packages_balance_due_idx", async () => {
    const rows = await admin`select 1 from pg_indexes where indexname = 'client_packages_balance_due_idx'`;
    expect(rows).toHaveLength(1);
  });
});
