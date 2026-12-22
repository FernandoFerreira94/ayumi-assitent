// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Matriz de cenários da agenda: horário (futuro x passado) x status x pagamento x sinal.
// Cada `it` leva o número da linha da matriz em docs/modulos/agenda/pagamento-e-sinal.md ("Regras de tempo e pagamento").
const session = { tenantId: "" };
vi.mock("@/lib/tenant", () => {
  const t = async () => ({ tenantId: session.tenantId });
  return { requireTenant: t, requireWritableTenant: t };
});

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("matriz de cenários da agenda (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let core: typeof import("@/features/appointments/core");
  let pay: typeof import("@/features/appointments/payment");
  let wallet: typeof import("@/features/wallet/core");
  let act: typeof import("@/features/payments/charge-actions");
  let chg: typeof import("@/features/payments/charges");

  const now = new Date();
  const at = (h: number) => new Date(now.getTime() + h * 3_600_000);

  /** Atendimento de R$ 80 (1 h) começando `h` horas a partir de agora; `deposit` = sinal pedido (centavos). */
  const appt = async (h: number, status = "confirmed", deposit: number | null = null) =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,deposit_requested_cents)
      values (${T},${C},${S},${at(h).toISOString()},${at(h + 1).toISOString()},8000,${status},${deposit}) returning id`
    )[0].id as string;
  const row = async (id: string) =>
    (
      await admin`select status, auto_done_at, starts_at, paid_at, payment_method, price_cents, deposit_requested_cents
      from appointments where id = ${id}`
    )[0];
  const set = (id: string, status: "done" | "no_show" | "cancelled" | "confirmed") =>
    withTenant(T, (tx) => core.setStatus(tx, id, status, now));
  const view = async (id: string) => {
    const r = await row(id);
    const paidCents = await withTenant(T, (tx) => wallet.appointmentPaidCents(tx, id));
    return pay.paymentView({
      paidAt: r.paid_at,
      startsAt: r.starts_at,
      status: r.status,
      paymentMethod: r.payment_method,
      priceCents: r.price_cents,
      paidCents,
      depositRequestedCents: r.deposit_requested_cents,
      now,
    });
  };
  const deposit = (id: string, cents: number) =>
    withTenant(T, (tx) =>
      wallet.recordPayment(tx, { tenantId: T, clientId: C, appointmentId: id, amountCents: cents, method: "pix" }),
    );
  const ledger = async (id: string, kind: string) =>
    admin`select amount_cents from client_ledger where appointment_id = ${id} and kind = ${kind} order by created_at`;

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    ({ withTenant } = await import("@/db/client"));
    core = await import("@/features/appointments/core");
    pay = await import("@/features/appointments/payment");
    wallet = await import("@/features/wallet/core");
    act = await import("@/features/payments/charge-actions");
    chg = await import("@/features/payments/charges");
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode) values ('Estúdio Matriz','mercadopago') returning id`;
    session.tenantId = T;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Esmaltação',60,8000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Bia Souza','+5511977770002') returning id`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,refresh_token,live_mode,expires_at)
      values (${T},'777','TEST-token','TG-r',false,${at(24 * 100)})`;
  });
  afterAll(async () => admin.end());

  it("1. futuro confirmado, Concluir: DONE_TOO_EARLY e segue confirmado", async () => {
    const id = await appt(48);
    expect(await set(id, "done")).toMatchObject({ ok: false, code: "DONE_TOO_EARLY" });
    expect((await row(id)).status).toBe("confirmed");
  });

  it("2. futuro, Faltou: NO_SHOW_TOO_EARLY", async () => {
    const id = await appt(48);
    expect(await set(id, "no_show")).toMatchObject({ ok: false, code: "NO_SHOW_TOO_EARLY" });
    expect((await row(id)).status).toBe("confirmed");
  });

  it("3. passado confirmado, Concluir: ok e selo 'pago no atendimento'", async () => {
    const id = await appt(-3);
    expect(await set(id, "done")).toMatchObject({ ok: true });
    expect((await view(id)).state).toBe("on_service");
  });

  it("4. passado concluído pelo sistema: auto_done_at preenchido e selo on_service", async () => {
    const id = await appt(-3);
    expect(await withTenant(T, (tx) => core.autoConcludePast(tx, now))).toBe(1);
    const r = await row(id);
    expect(r.status).toBe("done");
    expect(r.auto_done_at).not.toBeNull();
    expect((await view(id)).state).toBe("on_service");
  });

  it("5. futuro com sinal pedido e nada pago: deposit_requested", async () => {
    const id = await appt(48, "confirmed", 3000);
    expect((await view(id)).state).toBe("deposit_requested");
  });

  it("6. futuro com sinal pago: deposit (parcial segue como sinal pedido)", async () => {
    const id = await appt(48, "confirmed", 3000);
    await deposit(id, 1500);
    // Entrou só metade do pedido: o selo segue "sinal pedido" até entrar tudo
    expect((await view(id)).state).toBe("deposit_requested");
    await deposit(id, 1500);
    expect(await view(id)).toMatchObject({ state: "deposit", paidCents: 3000, remainingCents: 5000 });
  });

  it("7. MP: sinal vencido: state expired e horário continua confirmado", async () => {
    const id = await appt(48, "confirmed", 3000);
    const ch = await withTenant(T, (tx) => chg.openCharge(tx, id, now));
    await admin`update payments_online set expires_at = ${at(-1).toISOString()} where id = ${ch!.id}`;
    expect(await act.onlineChargeAction(id)).toMatchObject({ kind: "deposit", state: "expired" });
    expect((await row(id)).status).toBe("confirmed");
  });

  it("8. MP: sinal pago: state paid e horário confirmado", async () => {
    const id = await appt(48, "confirmed", 3000);
    const ch = await withTenant(T, (tx) => chg.openCharge(tx, id, now));
    await admin`update payments_online set status = 'paid', paid_at = ${now.toISOString()}, method = 'pix' where id = ${ch!.id}`;
    await deposit(id, 3000);
    expect(await act.onlineChargeAction(id)).toMatchObject({ state: "paid", method: "pix" });
    expect((await row(id)).status).toBe("confirmed");
    expect((await view(id)).state).toBe("deposit");
  });

  it("9. Pix próprio com cobrança antiga aberta: onlineChargeAction é null", async () => {
    const id = await appt(48, "confirmed", 3000);
    await withTenant(T, (tx) => chg.openCharge(tx, id, now));
    expect(await act.onlineChargeAction(id)).not.toBeNull();
    await admin`update tenants set deposit_mode = 'pix_key'`;
    expect(await act.onlineChargeAction(id)).toBeNull();
  });

  it("10. remarcar concluído para o futuro (pela edição): volta a aguardar confirmação e perde o 'concluído pelo sistema'", async () => {
    const id = await appt(-3);
    await withTenant(T, (tx) => core.autoConcludePast(tx, now));
    expect((await row(id)).status).toBe("done");
    const r = await withTenant(T, (tx) => core.editAppointment(tx, T, id, { date: "2031-01-10", time: "10:00", serviceId: S }));
    expect(r).toMatchObject({ ok: true });
    const after = await row(id);
    expect(after.status).toBe("pending_confirmation");
    expect(after.auto_done_at).toBeNull();
    // A baixa automática do concluir é anulada e o selo não diz "pago" num horário futuro
    expect(await withTenant(T, (tx) => wallet.appointmentPaidCents(tx, id))).toBe(0);
    expect((await view(id)).state).toBe("unpaid");
  });

  it("11. cancelar futuro com sinal pago: cancelled e o sinal vira crédito (com antecedência)", async () => {
    const id = await appt(72, "confirmed", 3000);
    await deposit(id, 3000);
    expect(await set(id, "cancelled")).toMatchObject({ ok: true });
    expect((await row(id)).status).toBe("cancelled");
    // Política padrão (Outcome): mais de 24 h de antecedência = tudo para crédito, nada retido
    expect((await ledger(id, "credit_in")).map((l) => l.amount_cents)).toEqual([3000]);
    expect(await ledger(id, "retained")).toHaveLength(0);
  });

  it("12. faltou após a hora, com sinal pago: no_show e o sinal sugerido fica retido", async () => {
    const id = await appt(-2, "confirmed", 3000);
    await deposit(id, 3000);
    expect(await set(id, "no_show")).toMatchObject({ ok: true });
    expect((await row(id)).status).toBe("no_show");
    // Política padrão: a falta retém o sinal sugerido (30% de R$ 80 = R$ 24); o resto vira crédito
    expect((await ledger(id, "retained")).map((l) => l.amount_cents)).toEqual([2400]);
    expect((await ledger(id, "credit_in")).map((l) => l.amount_cents)).toEqual([600]);
  });
});
