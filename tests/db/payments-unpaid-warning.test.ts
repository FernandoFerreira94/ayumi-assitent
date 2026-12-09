// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fakePort } from "../fake-port";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const now = new Date("2030-04-01T15:00:00Z"); // 12h em Brasília

d("aviso de sinal não pago (link do Mercado Pago vencido)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, cli: string, svc: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let uw: typeof import("@/features/payments/unpaid-warning");
  let pp: typeof import("@/features/payments/pay-page");
  const sent: string[] = [];
  const pushed: { title: string; body: string }[] = [];
  let down = false;
  const port = fakePort({
    sendText: async (_to: string, text: string) => {
      if (down) throw new Error("rede");
      sent.push(text);
      return { id: `wa${sent.length}` };
    },
  });
  const push = { send: async (_s: unknown, p: { title: string; body: string }) => void pushed.push(p) };
  const run = (at = now) => withTenant(T, (tx) => uw.sendUnpaidDepositWarnings(tx, T, port, push, at));

  /** Horário com sinal pedido e um link já vencido (criado 1 dia antes). */
  const expired = async (startsAt: string, status = "expired") => {
    const [{ id }] =
      await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status,deposit_requested_cents)
      values (${T},${cli},${svc},8000,${startsAt},${startsAt}::timestamptz + interval '1 hour','pending_confirmation',3000) returning id`;
    await admin`insert into payments_online (tenant_id,appointment_id,client_id,amount_cents,status,link_token_hash,expires_at,created_at)
      values (${T},${id},${cli},3000,${status},${"h" + id},${new Date(now.getTime() - 3_600_000)},${new Date(now.getTime() - 86_400_000)})`;
    return id as string;
  };

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    ({ withTenant } = await import("@/db/client"));
    uw = await import("@/features/payments/unpaid-warning");
    pp = await import("@/features/payments/pay-page");
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    sent.length = 0;
    pushed.length = 0;
    down = false;
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode) values ('Studio Yumi','mercadopago') returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977770002') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Unha',60,8000) returning id`;
    await admin`insert into "user" (id,name,email) values ('pf1','Dona','pf1@t.test') on conflict do nothing`;
    await admin`insert into push_subscriptions (tenant_id,user_id,endpoint,p256dh,auth) values (${T},'pf1','https://push.test/pf1','k','a')`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,live_mode,expires_at)
      values (${T},'777','TEST-token',false,${new Date(now.getTime() + 100 * 86_400_000)})`;
  });
  afterAll(async () => {
    delete process.env.MP_ENABLED;
    await admin.end();
  });

  it("pedido total vencido fala em pagamento (aviso, push e página do link)", async () => {
    const id = await expired("2030-04-10 17:00Z");
    await admin`update appointments set deposit_requested_cents = 8000 where id = ${id}`;
    expect(await run()).toEqual({ sent: 1, ownerOnly: 0, failed: 0 });
    expect(sent[0]).toMatch(/^Oi, Ana! Ainda não recebi o pagamento de R\$\s80,00 do seu horário/);
    expect(sent[0]).toMatch(/Sem o pagamento, o horário pode ser liberado/);
    expect(pushed.map((p) => p.title)).toEqual(["Ana não pagou o total"]);
    // Modelo "link_vencido": nome, data e hora
    const notice = port.notices.at(-1)!;
    expect(notice.kind).toBe("link_vencido");
    expect(Object.keys(notice.vars)).toEqual(["nome", "data", "hora"]);
    expect(notice.vars.nome).toBe("Ana");
    const token = /\/p\/([A-Za-z0-9_-]{20,64})/.exec(sent[0])?.[1] ?? "";
    expect(await pp.loadPayView(token, now)).toMatchObject({ state: "open", full: true, amountCents: 8000 });
  });

  it("manda uma vez só um link novo que abre, e avisa o responsável", async () => {
    const id = await expired("2030-04-10 17:00Z");
    expect(await run()).toEqual({ sent: 1, ownerOnly: 0, failed: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/^Oi, Ana! Ainda não recebi o sinal de R\$\s30,00 do seu horário de Unha .+\./);
    expect(sent[0]).toMatch(/horário pode ser liberado para outra pessoa/);
    const token = /\/p\/([A-Za-z0-9_-]{20,64})/.exec(sent[0])?.[1] ?? "";
    expect((await pp.loadPayView(token, now))?.state).toBe("open");
    expect(pushed.map((p) => p.title)).toEqual(["Ana não pagou o sinal"]);
    expect(pushed[0].body).toMatch(/Mandei um link novo/);
    // O link novo também vence: não manda de novo
    expect(await run(new Date(now.getTime() + 2 * 86_400_000))).toEqual({ sent: 0, ownerOnly: 0, failed: 0 });
    expect(sent).toHaveLength(1);
    const [m] = await admin`select count(*)::int n from messages where appointment_id = ${id}`;
    expect(m.n).toBe(1);
  });

  it("menos de 6 h para o horário: só o responsável é avisado", async () => {
    await expired("2030-04-01 19:00Z");
    expect(await run()).toEqual({ sent: 0, ownerOnly: 1, failed: 0 });
    expect(sent).toHaveLength(0);
    expect(pushed[0].body).toMatch(/Confira se o horário continua/);
    expect(await run()).toEqual({ sent: 0, ownerOnly: 0, failed: 0 });
  });

  it("WhatsApp fora: nada fica marcado e tenta na próxima rodada", async () => {
    await expired("2030-04-10 17:00Z");
    down = true;
    expect(await run()).toEqual({ sent: 0, ownerOnly: 0, failed: 1 });
    expect(pushed).toHaveLength(0);
    down = false;
    expect(await run()).toEqual({ sent: 1, ownerOnly: 0, failed: 0 });
  });

  it("de madrugada, Pix próprio, já pago ou cancelado: nada sai", async () => {
    const id = await expired("2030-04-10 17:00Z");
    expect(await run(new Date("2030-04-02T03:00:00Z"))).toEqual({ sent: 0, ownerOnly: 0, failed: 0 });
    await admin`update appointments set status = 'cancelled' where id = ${id}`;
    expect(await run()).toEqual({ sent: 0, ownerOnly: 0, failed: 0 });
    await admin`update appointments set status = 'pending_confirmation' where id = ${id}`;
    await admin`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method) values (${T},${cli},${id},'payment',3000,'pix')`;
    expect(await run()).toEqual({ sent: 0, ownerOnly: 0, failed: 0 });
    await admin`delete from client_ledger`;
    await admin`update tenants set deposit_mode = 'pix_key'`;
    expect(await run()).toEqual({ sent: 0, ownerOnly: 0, failed: 0 });
    expect(sent).toHaveLength(0);
  });
});
