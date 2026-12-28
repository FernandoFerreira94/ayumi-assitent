// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";
import { getDb } from "@/db/client";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2026-12-28T15:00:00Z");
const PHONE = "+5511988887777";

d("dias grátis e contatos (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let grant: typeof import("@/features/billing/trial-grant");
  let leads: typeof import("@/features/comandos-dono/leads");
  let T: string;

  const tenant = async (phone: string | null = null) => {
    const [r] = await db`insert into tenants (name, business_phone, created_at) values ('S', ${phone}, ${NOW.toISOString()}) returning id`;
    return r!.id as string;
  };
  const owner = async (t: string, o: { phone?: string; email?: string; verified?: boolean } = {}) => {
    const id = `tg-${Math.random().toString(36).slice(2)}`;
    await db`insert into "user" (id, name, email, "emailVerified") values (${id}, 'D', ${o.email ?? `${id}@t.test`}, ${o.verified ?? true})`;
    await db`insert into memberships (user_id, tenant_id, role, phone_e164) values (${id}, ${t}, 'owner', ${o.phone ?? null})`;
  };
  const row = async (t: string) => (await db`select * from tenants where id = ${t}`)[0]!;
  const lead = (l: Partial<import("@/features/comandos-dono/leads").LeadInput> = {}) => ({
    name: "Maria Júlia", phone: PHONE, email: null, note: null, ...l,
  });
  const reserve = async (l = lead(), days = 30) => {
    const r = await getDb().transaction(async (tx) => {
      const u = await leads.upsertLead(tx, l);
      if (u === "conflict") throw new Error("conflict");
      await leads.reserveGrant(tx, u.id, days, NOW);
      return u;
    });
    return r.id;
  };

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    grant = await import("@/features/billing/trial-grant");
    leads = await import("@/features/comandos-dono/leads");
  });
  afterAll(async () => {
    await db`delete from platform_leads`;
    await db.end();
  });
  beforeEach(async () => {
    await db`delete from platform_leads`;
    await db`delete from billing_subscriptions`;
    await db`delete from memberships where user_id like 'tg-%'`;
    await db`delete from "user" where id like 'tg-%'`;
    T = await tenant();
  });

  const set = (t: string) =>
    getDb().transaction((tx) => grant.setTrialEnd(tx, t, (x) => grant.extendedEnd(x.currentEnd, 30, NOW), NOW));

  it("teste vencido em só consulta volta ao normal", async () => {
    await db`update tenants set trial_ends_at = '2026-12-01', read_only_since = '2026-12-01', purge_at = '2027-03-01',
      purge_warned_at = now(), trial_warned_at = now(), trial_last_day_at = now() where id = ${T}`;
    const r = await set(T);
    expect(r).toEqual({ ok: true, endsAt: new Date("2027-01-27T15:00:00Z") });
    const x = await row(T);
    expect([x.read_only_since, x.purge_at, x.purge_warned_at, x.trial_warned_at, x.trial_last_day_at]).toEqual([null, null, null, null, null]);
    expect(x.trial_ends_at).toEqual(new Date("2027-01-27T15:00:00Z"));
  });

  it.each([
    ["active", null],
    ["past_due", null],
    ["canceled", "2026-12-01T00:00:00Z"],
    ["pending", null],
  ])("recusa assinatura %s", async (status, periodEnd) => {
    await db`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, current_period_end, created_at)
      values (${T}, 'individual', 'month', ${status}, 3990, ${periodEnd}, ${NOW.toISOString()})`;
    const before = await row(T);
    await expect(set(T)).resolves.toEqual({ ok: false, reason: "subscribed" });
    expect((await row(T)).trial_ends_at).toEqual(before.trial_ends_at);
  });

  it("recusa conta encerrada, de teste interno ou inexistente", async () => {
    await db`update tenants set closed_at = now() where id = ${T}`;
    await expect(set(T)).resolves.toEqual({ ok: false, reason: "closed" });
    await db`update tenants set closed_at = null, billing_test = true where id = ${T}`;
    await expect(set(T)).resolves.toEqual({ ok: false, reason: "test_account" });
    await expect(set("00000000-0000-0000-0000-000000000000")).resolves.toEqual({ ok: false, reason: "not_found" });
  });

  it.each([
    ["telefone do estabelecimento", "business"],
    ["telefone da dona, sem o nono dígito", "owner"],
    ["e-mail confirmado", "email"],
  ])("aplica a reserva no primeiro acesso por %s", async (_n, how) => {
    await reserve(how === "email" ? lead({ phone: null, email: "Maria@Ex.com" }) : lead());
    if (how === "business") await db`update tenants set business_phone = ${PHONE} where id = ${T}`;
    await owner(T, how === "owner" ? { phone: "+551188887777" } : how === "email" ? { email: "maria@ex.com" } : {});
    await expect(grant.applyReservedGrant(T, NOW)).resolves.toBe(true);
    expect((await row(T)).trial_ends_at).toEqual(new Date("2027-01-27T15:00:00Z"));
    await expect(grant.applyReservedGrant(T, NOW)).resolves.toBe(false);
  });

  it("e-mail não confirmado não aplica; outra conta com o mesmo telefone não ganha de novo", async () => {
    await reserve(lead({ phone: null, email: "x@ex.com" }));
    await owner(T, { email: "x@ex.com", verified: false });
    await expect(grant.applyReservedGrant(T, NOW)).resolves.toBe(false);
    await reserve();
    await db`update tenants set business_phone = ${PHONE} where id = ${T}`;
    await expect(grant.applyReservedGrant(T, NOW)).resolves.toBe(true);
    const other = await tenant(PHONE);
    await expect(grant.applyReservedGrant(other, NOW)).resolves.toBe(false);
  });

  it("conta recusada não consome a reserva", async () => {
    await reserve();
    await db`update tenants set business_phone = ${PHONE}, billing_test = true where id = ${T}`;
    await expect(grant.applyReservedGrant(T, NOW)).resolves.toBe(false);
    expect((await db`select grant_applied_at from platform_leads`)[0]!.grant_applied_at).toBeNull();
  });

  it("mesmo telefone atualiza sem apagar o e-mail; dado de dois contatos conflita", async () => {
    const up = (l: ReturnType<typeof lead>) => getDb().transaction((tx) => leads.upsertLead(tx, l));
    await up(lead({ email: "m@ex.com", note: "a" }));
    await up(lead({ name: "Maria J.", note: "b" }));
    expect(await db`select name, email, note from platform_leads`).toEqual([{ name: "Maria J.", email: "m@ex.com", note: "b" }]);
    await up(lead({ phone: "+5511977776666" }));
    await expect(up(lead({ phone: "+5511977776666", email: "M@ex.com" }))).resolves.toBe("conflict");
  });

  it("busca por nome, telefone ou e-mail e acha contas", async () => {
    await reserve();
    expect((await leads.findLeads("maria")).map((l) => l.name)).toEqual(["Maria Júlia"]);
    expect(await leads.findLeads("98888-7777")).toHaveLength(1);
    expect(await leads.findLeads("%")).toHaveLength(0);
    await db`update tenants set business_phone = ${PHONE} where id = ${T}`;
    await owner(T);
    await expect(leads.findAccounts({ phone: PHONE, email: null })).resolves.toEqual([T]);
    await expect(leads.findAccounts({ phone: null, email: "ninguem@ex.com" })).resolves.toEqual([]);
  });
});
