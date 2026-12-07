// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("tabelas do Mercado Pago (0084, 0085)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, T2: string, cli: string, appt: string;
  let withTenant: typeof import("@/db/client").withTenant;

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name) values ('Estabelecimento A') returning id`;
    [{ id: T2 }] = await admin`insert into tenants (name) values ('Estabelecimento B') returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana','+5511977770001') returning id`;
    const [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Unha',60,5000) returning id`;
    [{ id: appt }] =
      await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status)
      values (${T},${cli},${svc},5000,'2030-04-10 13:00Z','2030-04-10 14:00Z','pending_confirmation') returning id`;
  });
  afterAll(async () => admin.end());

  it("padrão do estabelecimento continua o Pix próprio", async () => {
    const [t] = await admin`select deposit_mode, accept_card from tenants where id = ${T}`;
    expect(t).toEqual({ deposit_mode: "pix_key", accept_card: true });
  });

  it("só uma cobrança aberta por horário", async () => {
    const ins = (
      h: string,
    ) => admin`insert into payments_online (tenant_id,appointment_id,client_id,amount_cents,link_token_hash,expires_at)
      values (${T},${appt},${cli},3000,${h},now() + interval '1 day')`;
    await ins("h1");
    await expect(ins("h2")).rejects.toThrow();
    await admin`update payments_online set status = 'expired' where link_token_hash = 'h1'`;
    await ins("h3");
  });

  it("o mesmo pagamento externo não entra duas vezes no extrato", async () => {
    const ins =
      () => admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method,external_id)
      values (${T},${cli},${appt},'payment',3000,'pix','mp:123')`;
    await ins();
    await expect(ins()).rejects.toThrow();
  });

  it("outro estabelecimento não vê a conta nem as cobranças (RLS)", async () => {
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,live_mode,expires_at)
      values (${T},'999','x',false,now() + interval '180 days')`;
    const seen = await withTenant(T2, async (tx) => {
      const { paymentAccounts, paymentsOnline } = await import("@/db/schema");
      return [(await tx.select().from(paymentAccounts)).length, (await tx.select().from(paymentsOnline)).length];
    });
    expect(seen).toEqual([0, 0]);
    const own = await withTenant(T, async (tx) => {
      const { paymentAccounts } = await import("@/db/schema");
      return (await tx.select().from(paymentAccounts)).length;
    });
    expect(own).toBe(1);
  });

  it("link agendado (0093): as duas colunas existem e aceitam null", async () => {
    const [a] = await admin`select deposit_link_at, deposit_link_sent_at from appointments where id = ${appt}`;
    expect(a).toEqual({ deposit_link_at: null, deposit_link_sent_at: null });
    await admin`update appointments set deposit_link_at = ${"2030-04-08 12:00Z"}::timestamptz where id = ${appt}`;
    const [b] = await admin`select deposit_link_at, deposit_link_sent_at from appointments where id = ${appt}`;
    expect(b.deposit_link_at).toEqual(new Date("2030-04-08T12:00:00Z"));
    expect(b.deposit_link_sent_at).toBeNull();
  });
});
