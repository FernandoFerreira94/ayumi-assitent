// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("recebimento das assinaturas (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let receiver: typeof import("@/features/billing/receiver");

  const row = {
    mpUserId: "1234564821",
    displayName: "WebCode Software",
    accountHint: "4821",
    accessToken: "cifrado-a",
    refreshToken: "cifrado-r",
    expiresAt: new Date("2027-06-01T00:00:00Z"),
    liveMode: true,
    connectedAt: new Date("2026-12-17T12:00:00Z"),
    lastError: null,
    lastErrorAt: null,
  };

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    receiver = await import("@/features/billing/receiver");
  });
  afterAll(async () => {
    await db`delete from billing_receiver`;
    await db`delete from tenants`;
    await db.end();
  });
  beforeEach(async () => {
    await db`delete from billing_receiver`;
    await db`delete from tenants`;
  });

  it("sem linha, o store devolve null", async () => {
    await expect(receiver.drizzleReceiverStore().get()).resolves.toBeNull();
  });

  it("grava e troca mantendo uma linha só", async () => {
    const s = receiver.drizzleReceiverStore();
    await s.save(row);
    await s.save({ ...row, mpUserId: "999990001", accountHint: "0001" });
    const rows = await db`select mp_user_id, last_error from billing_receiver`;
    expect(rows).toHaveLength(1);
    expect(rows[0].mp_user_id).toBe("999990001");
  });

  it("markError grava o código e a hora", async () => {
    const s = receiver.drizzleReceiverStore();
    await s.save(row);
    await s.markError("auth_refused", new Date("2026-12-18T10:00:00Z"));
    const got = await s.get();
    expect(got?.lastError).toBe("auth_refused");
    expect(got?.lastErrorAt?.toISOString()).toBe("2026-12-18T10:00:00.000Z");
  });

  it("app_user não enxerga a tabela (só o servidor)", async () => {
    const r = await db`select has_table_privilege('app_user', 'billing_receiver', 'SELECT') as can`;
    expect(r[0].can).toBe(false);
  });

  it("conta assinaturas no cartão com preapproval ativo, pendente ou em atraso; ignora Pix e canceladas", async () => {
    const [t] = await db`insert into tenants (name) values ('Salão R') returning id`;
    const sub = (status: string, method: string, mp: string | null) =>
      db`insert into billing_subscriptions (tenant_id, plan_id, interval, payment_method, status, amount_cents, mp_preapproval_id)
         values (${t.id}, 'individual', 'month', ${method}, ${status}, 4990, ${mp})`;
    // índices parciais: no máximo uma pending e uma active/past_due por salão, então um salão por linha
    await sub("canceled", "card", "mp-old");
    await sub("expired", "card", "mp-exp");
    await sub("active", "pix", null);
    const s = receiver.drizzleReceiverStore();
    await expect(s.countCardSubscriptions()).resolves.toBe(0);
    await db`delete from billing_subscriptions where status = 'active'`;
    await sub("active", "card", "mp-live");
    await expect(s.countCardSubscriptions()).resolves.toBe(1);
  });

  it("billingCollectorId usa a conta conectada; sem linha, a variável", async () => {
    await expect(receiver.billingCollectorId({ MP_BILLING_COLLECTOR_ID: " 111 " })).resolves.toBe("111");
    await receiver.drizzleReceiverStore().save(row);
    await expect(receiver.billingCollectorId({ MP_BILLING_COLLECTOR_ID: "111" })).resolves.toBe("1234564821");
  });
});
