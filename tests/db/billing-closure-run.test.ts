// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";
import type { ClosureDeps } from "@/features/billing/closure-run";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const PERIOD_END = new Date("2026-12-07T03:00:00Z");
const NOW = new Date("2026-12-07T12:00:00Z");
const DAY = 24 * 3_600_000;

d("pós-cancelamento: entrada no só consulta (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let run: typeof import("@/features/billing/closure-run");
  let apply: typeof import("@/features/billing/apply");
  let db: ReturnType<typeof import("@/db/client").getDb>;
  let T: string;
  let U: string;
  let serviceId: string;
  let deps: ClosureDeps;

  const sub = async (
    tenant: string,
    status: string,
    o: { periodEnd?: Date | null; mp?: string | null } = {},
  ): Promise<string> => {
    const [{ id }] = await admin`insert into billing_subscriptions
      (tenant_id, plan_id, interval, status, amount_cents, current_period_end, mp_preapproval_id)
      values (${tenant}, 'individual', 'month', ${status}, 3990, ${o.periodEnd === undefined ? PERIOD_END : o.periodEnd}, ${o.mp ?? null})
      returning id`;
    return id;
  };
  const appt = async (tenant: string, phone: string | null, name: string, startsAt: Date, status = "confirmed") => {
    const [{ id: cid }] = await admin`insert into clients (tenant_id, name, phone_e164) values (${tenant}, ${name}, ${phone}) returning id`;
    await admin`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
      values (${tenant}, ${cid}, ${serviceId}, ${startsAt}, ${new Date(startsAt.getTime() + 3_600_000)}, 5000, ${status})`;
  };
  const tenant = async (id: string) => (await admin`select * from tenants where id = ${id}`)[0];

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    vi.stubEnv("BILLING_COURTESY_EMAILS", "cortesia@example.test");
    run = await import("@/features/billing/closure-run");
    apply = await import("@/features/billing/apply");
    db = (await import("@/db/client")).getDb();
    await admin`truncate tenants cascade`;
    await admin`delete from "user"`;
  });
  beforeEach(async () => {
    await admin`delete from appointments`;
    await admin`delete from clients`;
    await admin`delete from services`;
    await admin`delete from billing_courtesy_grants`;
    await admin`delete from billing_payments`;
    await admin`delete from billing_subscriptions`;
    await admin`delete from memberships`;
    await admin`delete from "user"`;
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Studio Lia') returning id`;
    [{ id: U }] = await admin`insert into tenants (name) values ('Outro') returning id`;
    [{ id: serviceId }] = await admin`insert into services (tenant_id, name, duration_min, price_cents) values (${T}, 'Unha', 60, 5000) returning id`;
    deps = {
      sendEmail: async () => true,
      purge: async () => undefined,
    };
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin`delete from "user"`;
    await admin.end();
  });

  it("assinatura cancelada com período vencido põe o estabelecimento em só consulta (+90 dias)", async () => {
    await sub(T, "canceled");
    const r = await run.runAccountClosure(deps, NOW);
    expect(r.enteredReadOnly).toBe(1);
    const t = await tenant(T);
    expect(t.read_only_since).toEqual(PERIOD_END);
    expect(t.purge_at).toEqual(new Date(PERIOD_END.getTime() + 90 * DAY));
    expect((await tenant(U)).read_only_since).toBeNull();
  });

  it("período ainda não acabou: nada muda e nada muda", async () => {
    await sub(T, "canceled", { periodEnd: new Date(NOW.getTime() + 3 * DAY) });
    await appt(T, "+5511999990001", "Ana Lima", new Date(NOW.getTime() + 2 * DAY));
    const r = await run.runAccountClosure(deps, NOW);
    expect(r.enteredReadOnly).toBe(0);
    expect((await tenant(T)).read_only_since).toBeNull();
  });

  it("assinatura vigente, cortesia ativa ou sem período: não entra", async () => {
    await sub(T, "canceled");
    await sub(T, "active", { mp: "pre-1" });
    expect((await run.runAccountClosure(deps, NOW)).enteredReadOnly).toBe(0);

    await admin`delete from billing_subscriptions`;
    await sub(T, "canceled");
    await admin`insert into billing_courtesy_grants (tenant_id, days, source, starts_at, ends_at)
      values (${T}, 14, 'admin', ${NOW}, ${new Date(NOW.getTime() + 14 * DAY)})`;
    expect((await run.runAccountClosure(deps, NOW)).enteredReadOnly).toBe(0);

    await admin`delete from billing_courtesy_grants`;
    await admin`delete from billing_subscriptions`;
    await sub(T, "canceled", { periodEnd: null });
    expect((await run.runAccountClosure(deps, NOW)).enteredReadOnly).toBe(0);
    expect((await tenant(T)).read_only_since).toBeNull();
  });

  it("conta de cortesia por e-mail nunca entra", async () => {
    await admin`insert into "user" (id, name, email) values ('u-c', 'Lia', 'Cortesia@Example.test')`;
    await admin`insert into memberships (user_id, tenant_id) values ('u-c', ${T})`;
    await sub(T, "canceled");
    expect((await run.runAccountClosure(deps, NOW)).enteredReadOnly).toBe(0);
    expect((await tenant(T)).read_only_since).toBeNull();
  });

  it("nenhuma mensagem sai para clientes: nem WhatsApp, nem e-mail", async () => {
    await sub(T, "canceled");
    await appt(T, "+5511999990001", "Ana Lima", new Date("2026-12-10T17:30:00Z"));
    await appt(T, "+5511999990002", "Bia", new Date("2026-12-11T12:00:00Z"), "pending_confirmation");
    const mails: unknown[] = [];
    deps.sendEmail = async (m) => {
      mails.push(m);
      return true;
    };
    expect(Object.keys(deps).sort()).toEqual(["purge", "sendEmail"]); // sem canal de envio a cliente
    const r1 = await run.runAccountClosure(deps, NOW);
    expect(r1).toEqual({ enteredReadOnly: 1, warned: 0, purged: 0, failed: 0 });
    const r2 = await run.runAccountClosure(deps, new Date(NOW.getTime() + 3_600_000));
    expect(r2).toEqual({ enteredReadOnly: 0, warned: 0, purged: 0, failed: 0 });
    expect(mails).toHaveLength(0);
  });

  it("reativar (preapproval authorized na linha nova) zera as colunas; o job seguinte não reentra", async () => {
    const old = await sub(T, "canceled", { mp: "pre-old" });
    await run.runAccountClosure(deps, NOW);
    expect((await tenant(T)).read_only_since).not.toBeNull();
    await admin`update tenants set purge_warned_at = ${NOW} where id = ${T}`;
    const [{ id: nid }] = await admin`insert into billing_subscriptions
      (tenant_id, plan_id, interval, status, amount_cents, replaces_id)
      values (${T}, 'individual', 'month', 'pending', 3990, ${old}) returning id`;
    const res = await apply.applyPreapproval(
      db,
      {
        id: "pre-new",
        status: "authorized",
        externalReference: nid,
        amountCents: 3990,
        currency: "BRL",
        interval: "month",
        nextPaymentAt: new Date("2027-01-07T12:00:00Z"),
      },
      NOW,
    );
    expect(res.applied).toBe("activated");
    const t = await tenant(T);
    expect(t.read_only_since).toBeNull();
    expect(t.purge_at).toBeNull();
    expect(t.purge_warned_at).toBeNull();
    expect((await run.runAccountClosure(deps, new Date(NOW.getTime() + DAY))).enteredReadOnly).toBe(0);
  });
});
