// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// WhatsApp simulado: guarda o que sairia pela Evolução
const sent: { to: string; text: string }[] = [];
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => ({
    sendText: async (to: string, text: string) => {
      sent.push({ to, text });
      return { id: `wa${sent.length}` };
    },
    // Avisos do salão (cobrança, lembrete) saem por aqui desde a parte 1 do WhatsApp oficial; na Evolução vale o texto pronto
    sendNotice: async (to: string, n: { text: string }) => {
      sent.push({ to, text: n.text });
      return { id: `wa${sent.length}` };
    },
  }),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const now = new Date("2030-04-01T12:00:00Z");

d("sinal de quem aluga sai no Pix dela (R2)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, cli: string, svc: string, elis: string;
  let booking: typeof import("@/features/messaging/booking-send");
  let charges: typeof import("@/features/payments/charges");
  let link: typeof import("@/features/payments/scheduled-link");
  let msgs: typeof import("@/features/messaging/appointment-messages");
  let approval: typeof import("@/features/public-booking/approval");
  let withTenant: typeof import("@/db/client").withTenant;

  const appt = async (pro: string) =>
    (
      await admin`insert into appointments (tenant_id,client_id,service_id,professional_id,price_cents,starts_at,ends_at,status,deposit_requested_cents)
      values (${T},${cli},${svc},${pro},8000,'2030-04-10 13:00Z','2030-04-10 14:00Z','confirmed',3000) returning id`
    )[0].id as string;

  /** Reserva esperando o sinal (é o estado em que a cobrança sai). */
  const reserva = async (pro: string) => {
    const id = await appt(pro);
    await admin`update appointments set status = 'pending_confirmation' where id = ${id}`;
    return id;
  };

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    booking = await import("@/features/messaging/booking-send");
    charges = await import("@/features/payments/charges");
    link = await import("@/features/payments/scheduled-link");
    msgs = await import("@/features/messaging/appointment-messages");
    approval = await import("@/features/public-booking/approval");
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    sent.length = 0;
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name, deposit_mode, pix_key, address_city, whatsapp_instance)
      values ('Studio Yumi','mercadopago','salao@pix.com','Santos','yumi') returning id`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977770002') returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Esmaltação',60,8000) returning id`;
    [{ id: elis }] = await admin`insert into professionals (tenant_id, display_name, position, bond, payout_method, payout_details)
      values (${T},'Elis',0,'rent','pix','elis@pix.com') returning id`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,refresh_token,live_mode,expires_at)
      values (${T},'777','TEST-token','TG-r',false,${new Date(now.getTime() + 100 * 86_400_000)})`;
  });
  afterAll(async () => admin.end());

  it("texto e copia e cola levam a chave dela e nenhuma cobrança é aberta no Mercado Pago", async () => {
    const id = await appt(elis);
    await booking.sendBookingMessage(T, id, now);

    const all = sent.map((m) => m.text).join("\n");
    expect(all).toContain("elis@pix.com");
    expect(all).not.toContain("salao@pix.com");
    expect(all).not.toContain("https://app.teste");
    const [{ n }] = await admin`select count(*)::int n from payments_online where appointment_id = ${id}`;
    expect(n).toBe(0);
  });

  it("quem aluga não abre cobrança no Mercado Pago, nem do sinal nem do restante", async () => {
    const id = await appt(elis);
    expect(await withTenant(T, (tx) => charges.openCharge(tx, id, now))).toBeNull();
    await admin`update appointments set deposit_requested_cents = null where id = ${id}`;
    expect(await withTenant(T, (tx) => charges.balanceDue(tx, id))).toBe(0);
  });

  it("link agendado do sinal sai com a chave dela", async () => {
    const id = await reserva(elis);
    const r = await link.sendDepositLinkNow(T, id, now);
    expect(r.r).toBe("sent");
    const all = sent.map((m) => m.text).join("\n");
    expect(all).toContain("elis@pix.com");
    expect(all).not.toContain("salao@pix.com");
  });

  it("prévia das mensagens do horário mostra a chave dela", async () => {
    const id = await reserva(elis);
    const r = await msgs.loadAppointmentMessages(T, id, now);
    if (!r.ok) throw new Error(r.code);
    const all = `${r.data.booking.preview}\n${r.data.confirm.preview}`;
    expect(all).toContain("elis@pix.com");
    expect(all).not.toContain("salao@pix.com");
    expect(r.data.confirm.deposit?.online ?? false).toBe(false);
  });

  it("aprovar pedido do link com sinal funciona mesmo o salão sem forma de receber", async () => {
    await admin`update tenants set deposit_mode = 'pix_key', pix_key = null where id = ${T}`;
    const id = await appt(elis);
    await admin`update appointments set booked_via = 'public', awaiting_owner = true, status = 'pending_confirmation',
      deposit_requested_cents = null where id = ${id}`;
    const r = await withTenant(T, (tx) => approval.approvePublicBooking(tx, id, { kind: "deposit", cents: 3000 }));
    expect(r.ok).toBe(true);
  });
});
