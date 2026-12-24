// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const ON = { BILLING_ENABLED: "true" };
const DAY = 24 * 3_600_000;

d("loadPlanView: teste grátis e só consulta pós-teste (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let view: typeof import("@/features/billing/view");
  let T: string;

  const trialEnds = (d: Date) => admin`update tenants set trial_ends_at = ${d} where id = ${T}`;
  const sub = (status: string, periodEnd: Date | null = null, mp: string | null = null) =>
    admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, current_period_end, mp_preapproval_id)
      values (${T}, 'individual', 'month', ${status}, 3990, ${periodEnd}, ${mp})`;

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    view = await import("@/features/billing/view");
  });
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    await admin`delete from "user" where id like 'u-%'`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Studio Lia') returning id`;
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin`delete from "user" where id like 'u-%'`;
    await admin.end();
  });

  it("sem assinatura e teste em curso: estado trial com o fim do teste", async () => {
    const end = new Date(Date.now() + 5 * DAY);
    await trialEnds(end);
    expect(await view.loadPlanView(T, "x@y.local", ON)).toMatchObject({
      state: "trial",
      trialEndsAt: end.toISOString(),
      readOnlyReason: null,
      planId: null,
    });
  });

  it("só a chave do cadastro ligada: conta sem assinatura aparece em teste", async () => {
    await trialEnds(new Date(Date.now() + 5 * DAY));
    expect((await view.loadPlanView(T, "x@y.local", { BILLING_CHECKOUT_ENABLED: "true" })).state).toBe("trial");
  });

  it("cobrança desligada ou cortesia por e-mail: nunca trial", async () => {
    await trialEnds(new Date(Date.now() + 5 * DAY));
    expect((await view.loadPlanView(T, "x@y.local", {})).state).toBe("off");
    await admin`insert into "user" (id, name, email) values ('u-c', 'Lia', 'dona@teste.local')`;
    await admin`insert into memberships (user_id, tenant_id) values ('u-c', ${T})`;
    expect((await view.loadPlanView(T, "x@y.local", { ...ON, BILLING_COURTESY_EMAILS: "dona@teste.local" })).state).toBe(
      "courtesy",
    );
  });

  it("com assinatura (pending, cancelada em curso ou active) o estado é o dela, com o fim do teste", async () => {
    const end = new Date(Date.now() + 5 * DAY);
    await trialEnds(end);
    await sub("pending");
    expect((await view.loadPlanView(T, "x@y.local", ON)).state).toBe("pending");
    await admin`delete from billing_subscriptions`;
    await sub("canceled", new Date(Date.now() + 3 * DAY), "pre-1");
    expect(await view.loadPlanView(T, "x@y.local", ON)).toMatchObject({ state: "canceled", trialEndsAt: end.toISOString() });
    await admin`delete from billing_subscriptions`;
    await sub("active", new Date(Date.now() + 20 * DAY), "pre-2");
    expect(await view.loadPlanView(T, "x@y.local", ON)).toMatchObject({ state: "active", trialEndsAt: end.toISOString() });
  });

  it("teste vencido sem assinatura e ainda fora do só consulta: none (o job leva a só consulta)", async () => {
    await trialEnds(new Date(Date.now() - DAY));
    expect((await view.loadPlanView(T, "x@y.local", ON)).state).toBe("none");
  });

  it("só consulta sem nenhuma assinatura cancelada: motivo trial; com cancelada: motivo canceled", async () => {
    const purge = new Date(Date.now() + 60 * DAY);
    await admin`update tenants set read_only_since = now() - interval '30 days', purge_at = ${purge} where id = ${T}`;
    expect(await view.loadPlanView(T, "x@y.local", ON)).toMatchObject({
      state: "read_only",
      readOnlyReason: "trial",
      readOnlyUntil: purge.toISOString(),
      planId: null,
    });
    await sub("canceled", new Date(Date.now() - 30 * DAY), "pre-old");
    expect(await view.loadPlanView(T, "x@y.local", ON)).toMatchObject({
      state: "read_only",
      readOnlyReason: "canceled",
      planId: "individual",
    });
  });

  it("assinar sai do só consulta: com assinatura active e colunas zeradas volta ao normal", async () => {
    await sub("active", new Date(Date.now() + 25 * DAY), "pre-new");
    const pv = await view.loadPlanView(T, "x@y.local", ON);
    expect(pv).toMatchObject({ state: "active", readOnlyReason: null, readOnlyUntil: null });
  });
});
