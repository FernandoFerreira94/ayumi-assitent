// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("cobrança online ligada ao pacote (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let tenant: string, clientId: string, pkgId: string;
  let n = 0;

  /** Insere uma cobrança; `target` define quais das duas pontas (horário/pacote) vão preenchidas. */
  const charge = (appointment: string | null, pkg: string | null, kind = "package") =>
    admin`insert into payments_online (tenant_id, appointment_id, client_package_id, client_id, amount_cents, kind, link_token_hash, expires_at)
      values (${tenant}, ${appointment}, ${pkg}, ${clientId}, 5000, ${kind}, ${`pkglink-${++n}`}, now() + interval '1 day')`;

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    [{ id: tenant }] = await admin`insert into tenants (name) values ('Estúdio Link Pacote') returning id`;
    [{ id: clientId }] =
      await admin`insert into clients (tenant_id, name) values (${tenant}, 'Cliente Link') returning id`;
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

  it("aceita cobrança de pacote com client_package_id e appointment_id nulo", async () => {
    await expect(charge(null, pkgId)).resolves.toBeDefined();
  });

  it("rejeita cobrança sem appointment_id e sem client_package_id", async () => {
    await expect(charge(null, null)).rejects.toThrow(/payments_online_target_chk/);
  });

  it("rejeita cobrança com appointment_id e client_package_id juntos", async () => {
    // O check roda antes das FKs; o uuid não precisa existir
    await expect(charge("00000000-0000-0000-0000-000000000001", pkgId, "deposit")).rejects.toThrow(
      /payments_online_target_chk/,
    );
  });

  it("cria o índice parcial client_packages_link_due_idx", async () => {
    const rows = await admin`select 1 from pg_indexes where indexname = 'client_packages_link_due_idx'`;
    expect(rows).toHaveLength(1);
  });
});
