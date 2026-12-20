// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("boas-vindas: registro de envio único (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let claim: typeof import("@/features/welcome/claim");
  let T: string;
  let TEST_T: string;

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    claim = await import("@/features/welcome/claim");
  });
  afterAll(async () => {
    await db`delete from tenants where name in ('Welcome Claim', 'Welcome Claim Teste')`;
    await db.end();
  });
  beforeEach(async () => {
    await db`delete from tenants where name in ('Welcome Claim', 'Welcome Claim Teste')`;
    [{ id: T }] = await db`insert into tenants (name) values ('Welcome Claim') returning id`;
    [{ id: TEST_T }] = await db`insert into tenants (name, billing_test) values ('Welcome Claim Teste', true) returning id`;
  });

  it("dois pedidos ao mesmo tempo: só um reserva", async () => {
    const r = await Promise.all([claim.claimWelcome(T, "whatsapp"), claim.claimWelcome(T, "whatsapp")]);
    expect(r.filter(Boolean)).toHaveLength(1);
  });

  it("os canais são independentes", async () => {
    await expect(claim.claimWelcome(T, "email")).resolves.toBe(true);
    await expect(claim.claimWelcome(T, "whatsapp")).resolves.toBe(true);
  });

  it("conta de teste não reserva", async () => {
    await expect(claim.claimWelcome(TEST_T, "email")).resolves.toBe(false);
    const rows = await db`select 1 from welcome_deliveries where tenant_id = ${TEST_T}`;
    expect(rows).toHaveLength(0);
  });

  it("markWelcomeSent preenche sent_at", async () => {
    await claim.claimWelcome(T, "email");
    await claim.markWelcomeSent(T, "email");
    const [row] = await db`select sent_at from welcome_deliveries where tenant_id = ${T} and channel = 'email'`;
    expect(row.sent_at).not.toBeNull();
  });
});
