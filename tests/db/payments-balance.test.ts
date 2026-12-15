// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MpPayment } from "@/features/payments/gateway";

// WhatsApp simulado: guarda o que sairia pela Evolução
const sent: { to: string; text: string }[] = [];
const wa = { down: false };
type NoticeLike = { kind: import("@/features/messaging/notice").TemplateKey; vars: Record<string, string>; text: string };
const notices = vi.hoisted(() => [] as { kind: string; vars: Record<string, string>; text: string }[]);
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => {
    const p = {
    sendText: async (to: string, text: string) => {
      if (wa.down) throw new Error("rede");
      sent.push({ to, text });
      return { id: `wa${sent.length}` };
    },
  };
    return {
      ...p,
      sendNotice: async (to: string, n: NoticeLike) => {
        (await import("@/features/messaging/notice")).assertNoticeVars(n);
        notices.push(n);
        return p.sendText(to, n.text);
      },
    };
  },
}));
const session = { tenantId: "" };
vi.mock("@/lib/tenant", () => {
  const t = async () => ({ tenantId: session.tenantId });
  return { requireTenant: t, requireWritableTenant: t };
});

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const now = new Date("2030-04-01T12:00:00Z");
const acc = { mpUserId: "777" };

d("link de cobrança do restante (Mercado Pago)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, cli: string, svc: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let ch: typeof import("@/features/payments/charges");
  let wallet: typeof import("@/features/wallet/core");
  let pp: typeof import("@/features/payments/pay-page");
  let act: typeof import("@/features/payments/charge-actions");

  // Atendimento de R$ 80 com sinal pedido de R$ 30
  const appt = async (startsAt = "2030-04-10 13:00Z", status = "confirmed") =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status,deposit_requested_cents)
      values (${T},${cli},${svc},8000,${startsAt},${startsAt}::timestamptz + interval '1 hour',${status},3000) returning id`
    )[0].id as string;
  const paid = (id: string, cents: number) =>
    withTenant(T, (tx) =>
      wallet.recordPayment(tx, { tenantId: T, clientId: cli, appointmentId: id, amountCents: cents, method: "pix" }),
    );
  const pay = (chargeId: string, over: Partial<MpPayment> = {}): MpPayment => ({
    id: String(Math.floor(Math.random() * 1e9)),
    status: "approved",
    amountCents: 5000,
    currency: "BRL",
    externalReference: chargeId,
    collectorId: "777",
    method: "pix",
    ...over,
  });
  const openBalance = (id: string) => withTenant(T, (tx) => ch.openBalanceCharge(tx, id, now));
  const apply = (p: MpPayment) => withTenant(T, (tx) => ch.applyProviderPayment(tx, p, acc, now));
  const row = async (id: string) =>
    (await admin`select status, paid_at, deposit_notice_at, payment_method from appointments where id = ${id}`)[0];

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    ({ withTenant } = await import("@/db/client"));
    ch = await import("@/features/payments/charges");
    wallet = await import("@/features/wallet/core");
    pp = await import("@/features/payments/pay-page");
    act = await import("@/features/payments/charge-actions");
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    sent.length = 0;
    wa.down = false;
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode, whatsapp_instance) values ('Studio Yumi','mercadopago','yumi') returning id`;
    session.tenantId = T;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977770002') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Esmaltação',60,8000) returning id`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,refresh_token,live_mode,expires_at)
      values (${T},'777','TEST-token','TG-r',false,${new Date(now.getTime() + 100 * 86_400_000)})`;
  });
  afterAll(async () => admin.end());

  it("cobra só o que falta (preço − sinal), vale 48 h e reenviar troca o token", async () => {
    const id = await appt();
    await paid(id, 3000);
    const a = await openBalance(id);
    expect(a!.amountCents).toBe(5000);
    expect(a!.expiresAt.toISOString()).toBe("2030-04-03T12:00:00.000Z");
    const b = await openBalance(id);
    expect(b!.id).toBe(a!.id);
    expect(await withTenant(T, (tx) => ch.chargeByToken(tx, a!.linkToken))).toBeNull();
    const [c] = await admin`select kind, status from payments_online where id = ${a!.id}`;
    expect(c).toMatchObject({ kind: "balance", status: "open" });
  });

  it("não abre: sinal ainda não pago, tudo pago, cancelado, Pix próprio", async () => {
    const id = await appt();
    expect(await openBalance(id)).toBeNull(); // falta o sinal: vale o link do sinal
    await paid(id, 3000);
    expect(await openBalance(await appt("2030-04-11 13:00Z", "cancelled"))).toBeNull();
    await paid(id, 5000);
    expect(await openBalance(id)).toBeNull();
    const other = await appt("2030-04-12 13:00Z");
    await paid(other, 3000);
    await admin`update tenants set deposit_mode = 'pix_key'`;
    expect(await openBalance(other)).toBeNull();
    expect(await withTenant(T, (tx) => ch.balanceDue(tx, other))).toBe(0);
  });

  it("valor mudou (pagou parte por fora): cancela a aberta e abre outra", async () => {
    const id = await appt();
    await paid(id, 3000);
    const a = await openBalance(id);
    await paid(id, 1000);
    const b = await openBalance(id);
    expect(b!.id).not.toBe(a!.id);
    expect(b!.amountCents).toBe(4000);
    expect((await admin`select status from payments_online where id = ${a!.id}`)[0].status).toBe("cancelled");
  });

  it("pago: entra no extrato do atendimento, baixa o falta e marca como pago, sem mexer na confirmação", async () => {
    const id = await appt();
    await paid(id, 3000);
    const c = (await openBalance(id))!;
    expect(await apply(pay(c.id, { id: "ORDB1" }))).toBe("confirmed");
    expect(await apply(pay(c.id, { id: "ORDB1" }))).toBe("duplicate");
    const [l] = await admin`select amount_cents, appointment_id, reason from client_ledger where external_id = 'mp:ORDB1'`;
    expect(l).toMatchObject({ amount_cents: 5000, appointment_id: id, reason: "Restante pelo Mercado Pago" });
    const a = await row(id);
    expect(a.paid_at).not.toBeNull();
    expect(a.payment_method).toBe("pix");
    expect(a.status).toBe("confirmed");
    expect(a.deposit_notice_at).toBeNull();
    expect((await admin`select status from payments_online where id = ${c.id}`)[0].status).toBe("paid");
  });

  it("valor diferente do pedido não é lançado; estorno devolve o falta", async () => {
    const id = await appt();
    await paid(id, 3000);
    const c = (await openBalance(id))!;
    expect(await apply(pay(c.id, { amountCents: 4000 }))).toBe("mismatch");
    expect((await admin`select 1 from client_ledger where external_id like 'mp:%'`).length).toBe(0);
    await admin`update payments_online set status = 'open' where id = ${c.id}`;
    await apply(pay(c.id, { id: "ORDB2" }));
    expect((await row(id)).paid_at).not.toBeNull();
    expect(await apply(pay(c.id, { id: "ORDB2", status: "refunded" }))).toBe("refunded");
    expect((await row(id)).paid_at).toBeNull();
    expect(await withTenant(T, (tx) => wallet.appointmentPaidCents(tx, id))).toBe(3000);
  });

  it("horário cancelado antes de pagar: o dinheiro vira crédito do cliente", async () => {
    const id = await appt();
    await paid(id, 3000);
    const c = (await openBalance(id))!;
    await admin`update appointments set status = 'cancelled' where id = ${id}`;
    expect(await apply(pay(c.id, { id: "ORDB3" }))).toBe("late_credit");
    const [l] = await admin`select appointment_id from client_ledger where external_id = 'mp:ORDB3'`;
    expect(l.appointment_id).toBeNull();
  });

  it("concluído com a baixa automática: o link cobra o restante e o pago de verdade substitui a baixa", async () => {
    const id = await appt("2030-03-31 13:00Z");
    await paid(id, 3000);
    await withTenant(T, (tx) =>
      wallet.recordPayment(tx, {
        tenantId: T,
        clientId: cli,
        appointmentId: id,
        amountCents: 5000,
        method: null,
        reason: wallet.AUTO_DONE_REASON,
      }),
    );
    await admin`update appointments set status = 'done' where id = ${id}`;
    expect(await withTenant(T, (tx) => wallet.appointmentPaidCents(tx, id))).toBe(8000);
    expect(await withTenant(T, (tx) => ch.balanceDue(tx, id))).toBe(5000);
    const c = (await openBalance(id))!;
    expect(c.amountCents).toBe(5000);
    expect(await apply(pay(c.id, { id: "ORDB4" }))).toBe("confirmed");
    // 30 (sinal) + 50 (link) valendo; a baixa automática foi anulada, sem pagar duas vezes
    expect(await withTenant(T, (tx) => wallet.appointmentPaidCents(tx, id))).toBe(8000);
    expect(await withTenant(T, (tx) => wallet.autoDonePaidCents(tx, id))).toBe(0);
    expect((await row(id)).paid_at).not.toBeNull();
  });

  it("link pago depois de o atendimento já estar quitado (dinheiro): vira crédito, sem pagar duas vezes", async () => {
    const id = await appt();
    await paid(id, 3000);
    const c = (await openBalance(id))!;
    await paid(id, 5000); // a dona recebeu em dinheiro enquanto o link estava no ar
    expect(await apply(pay(c.id, { id: "ORDB5" }))).toBe("late_credit");
    expect(await withTenant(T, (tx) => wallet.appointmentPaidCents(tx, id))).toBe(8000);
  });

  it("a página do cliente fala do restante e continua abrindo depois da hora do horário", async () => {
    const id = await appt("2030-04-01 11:00Z");
    await paid(id, 3000);
    const c = (await openBalance(id))!;
    const v = await pp.loadPayView(c.linkToken, now);
    expect(v).toMatchObject({ kind: "balance", state: "open", amountCents: 5000, restCents: 0 });
  });

  it("botão: manda o link do restante no WhatsApp e reenviar troca o link", async () => {
    const id = await appt();
    await paid(id, 3000);
    expect(await act.balanceOfferAction(id)).toEqual({ amountCents: 5000 });
    const r = await act.sendBalanceLinkAction(id);
    expect(r.ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toMatch(/Falta: R\$\s?50,00/);
    expect(sent[0].text).toMatch(/Sinal já pago: R\$\s?30,00/);
    expect(sent[0].text).not.toMatch(/\bOi\b/);
    const first = /\/p\/([A-Za-z0-9_-]{20,64})/.exec(sent[0].text)![1];
    const r2 = await act.sendBalanceLinkAction(id);
    expect(r2.ok).toBe(true);
    expect(await pp.loadPayView(first)).toBeNull();
    const online = await act.onlineChargeAction(id);
    expect(online).toMatchObject({ kind: "balance", state: "open", amountCents: 5000 });
  });

  it("botão: WhatsApp fora não troca o link; sem saldo ou sem conta, não oferece", async () => {
    const id = await appt();
    await paid(id, 3000);
    await act.sendBalanceLinkAction(id);
    const first = /\/p\/([A-Za-z0-9_-]{20,64})/.exec(sent[0].text)![1];
    wa.down = true;
    expect((await act.sendBalanceLinkAction(id)).ok).toBe(false);
    expect((await pp.loadPayView(first))?.state).toBe("open");
    wa.down = false;
    await admin`update payment_accounts set status = 'revoked'`;
    expect(await act.balanceOfferAction(id)).toBeNull();
    await admin`update payment_accounts set status = 'active'`;
    await paid(id, 5000);
    expect(await act.balanceOfferAction(id)).toBeNull();
    expect((await act.sendBalanceLinkAction(id)).ok).toBe(false);
  });
});
