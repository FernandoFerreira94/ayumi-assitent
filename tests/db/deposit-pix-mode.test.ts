// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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

d("sinal no Pix próprio x Mercado Pago (servidor)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, cli: string, svc: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let chmod: typeof import("@/features/payments/charges");
  let accounts: typeof import("@/features/payments/accounts");
  let act: typeof import("@/features/payments/charge-actions");

  // Atendimento de R$ 80 com sinal pedido de R$ 30
  const appt = async (startsAt = "2030-04-10 13:00Z", status = "confirmed") =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status,deposit_requested_cents)
      values (${T},${cli},${svc},8000,${startsAt},${startsAt}::timestamptz + interval '1 hour',${status},3000) returning id`
    )[0].id as string;

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    ({ withTenant } = await import("@/db/client"));
    chmod = await import("@/features/payments/charges");
    accounts = await import("@/features/payments/accounts");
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

  it("Pix próprio: 'Mandar novo link' diz o motivo e não manda nada", async () => {
    const id = await appt();
    await admin`update tenants set deposit_mode = 'pix_key'`;
    const r = await act.resendDepositLinkAction(id);
    expect(r).toMatchObject({ ok: false, code: "PAY_LINK_OFF" });
    expect(sent).toHaveLength(0);
  });

  it("Pix próprio: o quadro do Mercado Pago some, mas o pago continua visível", async () => {
    const id = await appt();
    const ch = await withTenant(T, (tx) => chmod.openCharge(tx, id, now));
    expect(await act.onlineChargeAction(id)).not.toBeNull();
    await admin`update tenants set deposit_mode = 'pix_key'`;
    expect(await act.onlineChargeAction(id)).toBeNull();
    await admin`update payments_online set status = 'paid', paid_at = ${now} where id = ${ch!.id}`;
    expect(await act.onlineChargeAction(id)).toMatchObject({ state: "paid" });
  });

  it("Mercado Pago, mas horário concluído: motivo 'fechado', não erro genérico", async () => {
    const id = await appt("2030-04-10 13:00Z", "done");
    expect(await act.resendDepositLinkAction(id)).toMatchObject({ ok: false, code: "PAY_LINK_CLOSED" });
  });

  it("trocar para Pix cancela as cobranças abertas", async () => {
    const id = await appt();
    await withTenant(T, (tx) => chmod.openCharge(tx, id, now));
    await withTenant(T, (tx) => accounts.cancelOpenCharges(tx, T));
    const [c] = await admin`select status from payments_online where appointment_id = ${id}`;
    expect(c.status).toBe("cancelled");
  });
});
