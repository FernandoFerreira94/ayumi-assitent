// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("tabelas de cobrança do assinante (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string;

  /** Insere uma assinatura individual mensal; `mp` opcional preenche mp_preapproval_id. */
  const sub = (tenant: string, status: string, mp: string | null = null) =>
    admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, mp_preapproval_id)
      values (${tenant}, 'individual', 'month', ${status}, 3990, ${mp}) returning id`;

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name) values ('Estúdio A') returning id`;
    [{ id: B }] = await admin`insert into tenants (name) values ('Estúdio B') returning id`;
  });
  afterAll(async () => admin.end());

  it("tenant novo ganha 7 dias de teste, nunca antes do corte de lançamento, sem avisos marcados", async () => {
    const [t] = await admin`select trial_ends_at, trial_warned_at, trial_last_day_at, created_at from tenants where id = ${A}`;
    const seteDias = t.created_at.getTime() + 7 * 86_400_000;
    expect(t.trial_ends_at.getTime()).toBe(Math.max(seteDias, Date.parse("2027-01-08T02:59:59.999Z")));
    expect(t.trial_warned_at).toBeNull();
    expect(t.trial_last_day_at).toBeNull();
  });

  it("estabelecimento A não lê a assinatura nem os pagamentos de B como app_user", async () => {
    const [{ id }] = await sub(B, "active");
    await admin`insert into billing_payments (tenant_id, subscription_id, mp_payment_id, amount_cents, status)
      values (${B}, ${id}, 'pay-b1', 3990, 'approved')`;
    const read = (tenant: string, table: string) =>
      admin.begin(async (tx) => {
        await tx`set local role app_user`;
        await tx`select set_config('app.tenant_id', ${tenant}, true)`;
        return tx.unsafe(`select id from ${table}`);
      });
    expect(await read(A, "billing_subscriptions")).toHaveLength(0);
    expect(await read(A, "billing_payments")).toHaveLength(0);
    expect(await read(B, "billing_subscriptions")).toHaveLength(1);
    expect(await read(B, "billing_payments")).toHaveLength(1);
    await admin`delete from billing_payments`;
    await admin`delete from billing_subscriptions`;
  });

  it("app_user não escreve em nenhuma das três tabelas e não lê os eventos", async () => {
    const as = (q: string) =>
      admin.begin(async (tx) => {
        await tx`set local role app_user`;
        await tx`select set_config('app.tenant_id', ${A}, true)`;
        return tx.unsafe(q);
      });
    await expect(
      as(
        `insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents) values ('${A}','individual','month','pending',3990)`,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(as(`update billing_subscriptions set status = 'active'`)).rejects.toThrow(/permission denied/);
    await expect(as(`delete from billing_subscriptions`)).rejects.toThrow(/permission denied/);
    await expect(as(`update billing_payments set status = 'approved'`)).rejects.toThrow(/permission denied/);
    await expect(as(`insert into billing_events (id) values ('x')`)).rejects.toThrow(/permission denied/);
    await expect(as(`select 1 from billing_events`)).rejects.toThrow(/permission denied/);
  });

  it("só uma pending por estabelecimento; active + pending convivem (troca para anual)", async () => {
    await sub(A, "pending");
    await expect(sub(A, "pending")).rejects.toThrow(/duplicate key/);
    await sub(B, "active");
    await sub(B, "pending");
    await admin`delete from billing_subscriptions`;
  });

  it("só uma active/past_due por estabelecimento; canceladas ficam como histórico", async () => {
    await sub(A, "active");
    await expect(sub(A, "past_due")).rejects.toThrow(/duplicate key/);
    await expect(sub(A, "active")).rejects.toThrow(/duplicate key/);
    await sub(A, "canceled");
    await sub(A, "canceled");
    await sub(A, "expired");
    await admin`delete from billing_subscriptions`;
  });

  it("mp_preapproval_id é único mas pode ser nulo em várias linhas", async () => {
    await sub(A, "canceled");
    await sub(A, "canceled");
    await sub(A, "canceled", "pre-1");
    await expect(sub(B, "canceled", "pre-1")).rejects.toThrow(/duplicate key/);
    await admin`delete from billing_subscriptions`;
  });

  it("recusa status, intervalo, plano e valor inválidos", async () => {
    await expect(sub(A, "paid")).rejects.toThrow(/check constraint/);
    await expect(
      admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
        values (${A}, 'individual', 'week', 'pending', 3990)`,
    ).rejects.toThrow(/check constraint/);
    await expect(
      admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
        values (${A}, 'gratis', 'month', 'pending', 3990)`,
    ).rejects.toThrow(/check constraint/);
    await expect(
      admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
        values (${A}, 'individual', 'month', 'pending', 0)`,
    ).rejects.toThrow(/check constraint/);
  });

  it("replaces_id referencia a própria tabela", async () => {
    const [{ id: old }] = await sub(A, "active");
    await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, replaces_id)
      values (${A}, 'individual', 'year', 'pending', 39900, ${old})`;
    await expect(
      admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents, replaces_id)
        values (${B}, 'individual', 'year', 'pending', 39900, ${"00000000-0000-0000-0000-000000000000"})`,
    ).rejects.toThrow(/foreign key/);
    await admin`delete from billing_subscriptions`;
  });

  it("pagamento repetido (mesmo mp_payment_id) viola a chave; status avança mas o valor não muda", async () => {
    const [{ id }] = await sub(A, "active");
    await admin`insert into billing_payments (tenant_id, subscription_id, mp_payment_id, amount_cents, status)
      values (${A}, ${id}, 'pay-1', 3990, 'approved')`;
    await expect(
      admin`insert into billing_payments (tenant_id, subscription_id, mp_payment_id, amount_cents, status)
        values (${A}, ${id}, 'pay-1', 3990, 'approved')`,
    ).rejects.toThrow(/duplicate key/);
    await admin`update billing_payments set status = 'refunded', status_detail = 'refunded' where mp_payment_id = 'pay-1'`;
    await expect(admin`update billing_payments set amount_cents = 1 where mp_payment_id = 'pay-1'`).rejects.toThrow(
      /amount_cents/,
    );
    await expect(
      admin`insert into billing_payments (tenant_id, subscription_id, mp_payment_id, amount_cents, status)
        values (${A}, ${id}, 'pay-2', 3990, 'quase')`,
    ).rejects.toThrow(/check constraint/);
    await admin`delete from billing_payments`;
    await admin`delete from billing_subscriptions`;
  });

  it("billing_events repetido com o mesmo id viola a chave", async () => {
    await admin`insert into billing_events (id) values ('billing:subscription_preapproval:req-1')`;
    await expect(
      admin`insert into billing_events (id) values ('billing:subscription_preapproval:req-1')`,
    ).rejects.toThrow(/duplicate key/);
    const [e] = await admin`select received_at, processed_at from billing_events`;
    expect(e.received_at).toBeInstanceOf(Date);
    expect(e.processed_at).toBeNull();
    await admin`delete from billing_events`;
  });
});

d("pacote pelo Mercado Pago e marca de aviso (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string;

  beforeAll(async () => {
    admin = postgres(url!, { max: 1 });
    [{ id: T }] = await admin`insert into tenants (name) values ('Estúdio C') returning id`;
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    await admin.end();
  });

  const pack = (method: string | null) =>
    admin`insert into billing_message_packs (tenant_id, pack_id, messages, amount_cents, status, method, checkout_url)
      values (${T}, 'msgs_500', 500, 4490, 'pending', ${method}, 'https://mp.test/pagar')`;

  it("aceita pix, card ou nada em method e recusa o resto", async () => {
    await pack("pix");
    await pack("card");
    await pack(null);
    await expect(pack("boleto")).rejects.toThrow(/check constraint/);
  });

  it("um aviso por mês, nível e limite", async () => {
    const mark = (level: string, limit: number) =>
      admin`insert into wa_usage_alerts (tenant_id, month, level, usage_limit) values (${T}, '2026-12', ${level}, ${limit})`;
    await mark("warn", 1200);
    await mark("stop", 1200);
    await mark("warn", 1700);
    await expect(mark("warn", 1200)).rejects.toThrow(/duplicate key/);
    await expect(mark("ok", 1200)).rejects.toThrow(/check constraint/);
  });

  it("app_user não lê wa_usage_alerts", async () => {
    await expect(
      admin.begin(async (tx) => {
        await tx`set local role app_user`;
        await tx`select set_config('app.tenant_id', ${T}, true)`;
        return tx`select * from wa_usage_alerts`;
      }),
    ).rejects.toThrow(/permission denied/);
  });
});
