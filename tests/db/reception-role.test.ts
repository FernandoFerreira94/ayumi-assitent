// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

/** Migration 0139: o banco aceita o papel Recepção (com ou sem profissional) e guarda quem registrou o pagamento. */
d("papel recepção no banco (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let T: string, pro: string, svc: string, cli: string;
  const stamp = Date.now();

  const user = async (id: string) => {
    await db`insert into "user" (id, name, email) values (${id}, ${id}, ${id + "@t.test"})`;
    return id;
  };

  beforeAll(async () => {
    db = postgres(url!, { max: 1, onnotice: () => {} });
    [{ id: T }] = await db`insert into tenants (name) values (${"Salão Recepção " + stamp}) returning id`;
    [{ id: pro }] = await db`insert into professionals (tenant_id, display_name, position) values (${T},'Ana',0) returning id`;
    [{ id: svc }] = await db`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: cli }] = await db`insert into clients (tenant_id,name,phone_e164) values (${T},'Cli',${"+5511" + String(stamp).slice(-9)}) returning id`;
  });
  afterAll(async () => {
    await db.end();
  });

  it("membership 'reception' passa com e sem profissional; papel desconhecido falha", async () => {
    const sem = await user(`rec-sem-${stamp}`);
    const com = await user(`rec-com-${stamp}`);
    const xyz = await user(`rec-xyz-${stamp}`);
    await db`insert into memberships (user_id, tenant_id, role) values (${sem}, ${T}, 'reception')`;
    await db`insert into memberships (user_id, tenant_id, role, professional_id) values (${com}, ${T}, 'reception', ${pro})`;
    await expect(db`insert into memberships (user_id, tenant_id, role) values (${xyz}, ${T}, 'xyz')`).rejects.toThrow(
      /memberships_role_check/,
    );
  });

  it("convite de recepção sem profissional passa; o de profissional sem profissional segue barrado", async () => {
    const expires = new Date(Date.now() + 86_400_000);
    await db`insert into team_invites (tenant_id, token_hash, role, expires_at) values (${T}, ${"r" + stamp}, 'reception', ${expires})`;
    await expect(
      db`insert into team_invites (tenant_id, token_hash, role, expires_at) values (${T}, ${"p" + stamp}, 'professional', ${expires})`,
    ).rejects.toThrow(/check constraint/);
  });

  it("appointments.paid_by guarda quem registrou o pagamento", async () => {
    const [row] = await db`
      insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, blocked_until, price_cents, paid_by)
      values (${T}, ${cli}, ${svc}, ${pro}, '2030-04-16T12:00:00Z', '2030-04-16T13:00:00Z', '2030-04-16T13:00:00Z', 8000, 'u1')
      returning paid_by`;
    expect(row.paid_by).toBe("u1");
  });
});
