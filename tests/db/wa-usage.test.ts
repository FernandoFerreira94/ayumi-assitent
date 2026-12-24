// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2026-12-20T12:00:00Z");

d("reserva, acerto e devolução do saldo de mensagens (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let usage: typeof import("@/features/messaging/usage");
  const billing = process.env.BILLING_ENABLED;

  beforeAll(async () => {
    assertTestDatabase();
    // Com a cobrança desligada o pagamento atrasado não pararia o envio
    process.env.BILLING_ENABLED = "true";
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    usage = await import("@/features/messaging/usage");
    await admin`truncate tenants cascade`;
  });
  afterAll(async () => {
    process.env.BILLING_ENABLED = billing;
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  // Cada caso tem o próprio salão: não precisa limpar o banco entre eles
  const salon = async (status = "active") => {
    const [{ id }] = await admin`insert into tenants (name, plan) values ('Studio Lia', 'empresa') returning id`;
    await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
      values (${id}, 'empresa_2_3', 'month', ${status}, 9990)`;
    return id as string;
  };
  const used = (tenantId: string, units: number, at = NOW, externalId: string | null = null, status = "sent") =>
    admin`insert into wa_usage (tenant_id, kind, units, franchise, status, external_id, created_at)
      values (${tenantId}, 'notice', ${units}, 1200, ${status}, ${externalId}, ${at})`;
  const pack = (tenantId: string, status: string, paidAt = "2026-12-10T12:00:00Z") =>
    admin`insert into billing_message_packs (tenant_id, pack_id, messages, amount_cents, status, paid_at, valid_until)
      values (${tenantId}, 'msgs_500', 500, 4990, ${status}, ${paidAt}, '2027-02-01T03:00:00Z')`;
  const rows = (tenantId: string) =>
    admin`select id, units, franchise, status, external_id from wa_usage where tenant_id = ${tenantId} order by created_at`;
  const remaining = async (tenantId: string, now = NOW) => (await usage.loadWaBalance(tenantId, now)).balance.remaining;
  const reserved = async (tenantId: string, kind: "notice" | "marketing" = "notice") => {
    const r = await usage.reserveUsage(tenantId, kind, NOW);
    if (!r.ok) throw new Error(r.reason);
    return r.id;
  };

  it("dois envios ao mesmo tempo com saldo para um: exatamente um sai", async () => {
    const t = await salon();
    await used(t, 1199);
    const results = await Promise.all([usage.reserveUsage(t, "notice", NOW), usage.reserveUsage(t, "notice", NOW)]);
    expect(results.map((r) => (r.ok ? "ok" : r.reason)).sort()).toEqual(["no_balance", "ok"]);
  });

  it("marketing precisa de 10 e aviso de 1", async () => {
    const t = await salon();
    await used(t, 1191);
    expect(await usage.reserveUsage(t, "marketing", NOW)).toEqual({ ok: false, reason: "no_balance" });
    expect((await usage.reserveUsage(t, "notice", NOW)).ok).toBe(true);

    const u = await salon();
    await used(u, 1190);
    const id = await reserved(u, "marketing");
    expect((await rows(u)).find((r) => r.id === id)).toMatchObject({ units: 10, franchise: 1200, status: "reserved" });
  });

  it("não trava dentro de uma transação que já gravou em messages", async () => {
    const t = await salon();
    const [{ id: client }] = await admin`insert into clients (tenant_id, name, phone_e164)
      values (${t}, 'Bia', '+5511933334444') returning id`;
    const { withTenant } = await import("@/db/client");
    const { messages } = await import("@/db/schema");
    await withTenant(t, async (tx) => {
      await tx.insert(messages).values({ tenantId: t, clientId: client, direction: "out", kind: "client", body: "oi" });
      const start = Date.now();
      expect((await usage.reserveUsage(t, "notice", NOW)).ok).toBe(true);
      expect(Date.now() - start).toBeLessThan(2000);
    });
  });

  it("released devolve o saldo; reserva sem acerto continua contando", async () => {
    const t = await salon();
    const first = await reserved(t);
    await reserved(t);
    expect(await remaining(t)).toBe(1198);
    await usage.settleUsage(first, { status: "released" });
    expect(await remaining(t)).toBe(1199);
  });

  it("envio das 23h do último dia do mês em Brasília conta no mês antigo", async () => {
    const t = await salon();
    await used(t, 100, new Date("2027-01-01T02:00:00Z"));
    expect(await remaining(t, new Date("2026-12-31T20:00:00Z"))).toBe(1100);
    expect(await remaining(t, new Date("2027-01-01T03:00:00Z"))).toBe(1200);
  });

  it("subir de faixa em janeiro não devolve o que dezembro gastou do pacote", async () => {
    const t = await salon();
    await pack(t, "approved");
    await used(t, 1500);
    await admin`update billing_subscriptions set plan_id = 'empresa_4_6' where tenant_id = ${t}`;
    const { balance } = await usage.loadWaBalance(t, new Date("2027-01-05T12:00:00Z"));
    expect(balance).toMatchObject({ planLeft: 2400, packLeft: 200 });
  });

  it("pacote reembolsado ou pendente não conta", async () => {
    const t = await salon();
    await pack(t, "refunded");
    await pack(t, "pending");
    expect(await remaining(t)).toBe(1200);
  });

  it("pagamento atrasado: pausado, sem linha nova e sem saldo", async () => {
    const t = await salon("past_due");
    await used(t, 5);
    expect(await usage.reserveUsage(t, "notice", NOW)).toEqual({ ok: false, reason: "paused" });
    expect(await rows(t)).toHaveLength(1);
    const zero = { limit: 0, used: 5, planLeft: 0, packLeft: 0, remaining: 0, packLimit: 0, packCount: 0, packUntil: null };
    expect((await usage.loadWaBalance(t, NOW)).balance).toEqual(zero);
  });

  it("acerto grava o id do WhatsApp", async () => {
    const t = await salon();
    await usage.settleUsage(await reserved(t), { status: "sent", externalId: "wamid.1" });
    expect((await rows(t))[0]).toMatchObject({ status: "sent", external_id: "wamid.1" });
  });

  it("aviso de falha devolve uma vez; falha depois de entregue não devolve", async () => {
    const t = await salon();
    const [{ id: client }] = await admin`insert into clients (tenant_id, name, phone_e164)
      values (${t}, 'Bia', '+5511933334444') returning id`;
    const sent = async (externalId: string, delivery: string) => {
      await admin`insert into messages (tenant_id, client_id, direction, kind, body, external_id, delivery)
        values (${t}, ${client}, 'out', 'client', 'oi', ${externalId}, ${delivery})`;
      await used(t, 1, NOW, externalId);
    };
    await sent("falhou", "sent");
    await sent("entregue", "delivered");
    const { applyDeliveries } = await import("@/features/messaging/delivery");
    const failed = (externalId: string) => ({ tenantId: t, externalId, delivery: "failed" as const });
    const status = async (externalId: string) => (await rows(t)).find((r) => r.external_id === externalId)!.status;

    await applyDeliveries([failed("falhou"), failed("entregue")]);
    expect(await status("falhou")).toBe("released");
    expect(await status("entregue")).toBe("sent");
    await applyDeliveries([failed("falhou")]);
    expect(await status("falhou")).toBe("released");
    expect(await remaining(t)).toBe(1199);
  });

  it("aviso de falha repetido devolve o saldo que ficou preso quando a devolução caiu", async () => {
    const t = await salon();
    const [{ id: client }] = await admin`insert into clients (tenant_id, name, phone_e164)
      values (${t}, 'Bia', '+5511933334444') returning id`;
    // Estado que sobra quando a situação foi gravada e a devolução no banco falhou
    await admin`insert into messages (tenant_id, client_id, direction, kind, body, external_id, delivery)
      values (${t}, ${client}, 'out', 'client', 'oi', 'preso', 'failed')`;
    await used(t, 1, NOW, "preso");
    const { applyDeliveries } = await import("@/features/messaging/delivery");
    await applyDeliveries([{ tenantId: t, externalId: "preso", delivery: "failed" }]);
    expect((await rows(t))[0].status).toBe("released");
  });

  it("o uso de um salão não afeta o outro", async () => {
    const a = await salon();
    const b = await salon();
    await used(a, 1200);
    await used(a, 1, NOW, "mesmo-id");
    await used(b, 1, NOW, "mesmo-id");
    await usage.releaseFailed(b, "mesmo-id");
    expect((await rows(a)).map((r) => r.status)).toEqual(["sent", "sent"]);
    expect(await remaining(b)).toBe(1200);
  });
});
