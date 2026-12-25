// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProofReading } from "@/features/deposit-proofs/rules";
import { pixCopyPaste } from "@/features/wallet/pix-brcode";
import { fakePort } from "../fake-port";

const h = vi.hoisted(() => ({ texts: [] as string[] }));
vi.mock("@/features/messaging/evolution", async () => {
  const { fakePort } = await import("../fake-port");
  return {
    messagingForInstance: () =>
      fakePort({
        sendText: async (_to: string, text: string) => {
          h.texts.push(text);
          return { id: `px${h.texts.length}-${Math.random()}` };
        },
      }),
  };
});
vi.mock("@/features/push/webpush", () => ({ pushFromEnv: () => null }));
vi.mock("@/features/reminders/quiet", () => ({
  isQuietHour: () => false,
  nextSendable: (d: Date) => d,
  QUIET_FROM_HOUR: 21,
  QUIET_UNTIL_HOUR: 6,
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-13T12:00:00-03:00"); // segunda
const DATE = "2030-05-14"; // terça: 09:00-12:00, pausa 10:30-11:00
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);
const png = Buffer.from("89504e470d0a1a0a", "hex");

d("agendamento online: pagar no Pix próprio (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, svc: string, svcDeposit: string;
  let bookPublic: typeof import("@/features/public-booking/book").bookPublic;
  let hashTicket: typeof import("@/features/public-booking/otp-rules").hashTicket;
  let sendBookingNow: typeof import("@/features/messaging/booking-send").sendBookingNow;
  let releaseExpiredHolds: typeof import("@/features/public-booking/holds").releaseExpiredHolds;
  let proofs: typeof import("@/features/deposit-proofs/core");
  let appts: typeof import("@/features/appointments/core");
  let withTenant: typeof import("@/db/client").withTenant;
  const deps = { whatsappOpen: async () => true, afterBooked: async () => {} };
  const port = fakePort({ sendText: async (_: string, t: string) => (h.texts.push(t), { id: `pp${h.texts.length}-${Math.random()}` }) });
  let n = 0;

  async function book(over: Record<string, unknown> = {}, now = NOW, phone = "+5511911110001") {
    const ticket = `tk-${++n}-${Math.random().toString(36).slice(2)}`;
    await admin`insert into public_booking_codes (tenant_id, phone_e164, code_hash, expires_at, used_at, ticket_hash, ticket_expires_at)
      values (${T}, ${phone}, 'x', ${later(10)}, ${NOW}, ${hashTicket(ticket)}, ${later(48 * 60)})`;
    return bookPublic("studio-pix", { ticket, serviceId: svcDeposit, date: DATE, time: "09:00", name: "Ana Nova", pay: "deposit", ...over }, now, deps);
  }
  const row = async () =>
    (await admin`select id, status, deposit_requested_cents, public_hold_until from appointments order by created_at desc limit 1`)[0];
  const messageOf = async () => {
    const msg = (await admin`select id from messages order by created_at desc limit 1`)[0]?.id;
    if (msg) return msg as string;
    const [c] = await admin`select id from clients limit 1`;
    return (await admin`insert into messages (tenant_id,client_id,direction,kind,body) values (${T},${c.id},'in','auto_reply','[foto]') returning id`)[0]
      .id as string;
  };
  const sendProof = async (over: Partial<ProofReading> = {}) => {
    const a = await row();
    const [c] = await admin`select id, name, phone_e164 as phone from clients limit 1`;
    return proofs.handleDepositProof(
      { tenantId: T, client: c as never, appointmentId: a.id, messageId: await messageOf(), externalId: `x${++n}` },
      {
        port,
        push: null,
        now: later(5),
        fetchMedia: async () => ({ mime: "image/png", data: png }),
        read: async () => ({
          isReceipt: true,
          amountCents: 1950,
          paidAt: later(1),
          txnId: `E${n}${Math.random()}`,
          payee: "yes",
          confidence: 0.95,
          ...over,
        }),
      },
    );
  };
  const openProofId = async () => (await admin`select id from deposit_proofs where resolved_at is null`)[0].id as string;

  beforeAll(async () => {
    ({ bookPublic } = await import("@/features/public-booking/book"));
    ({ hashTicket } = await import("@/features/public-booking/otp-rules"));
    ({ sendBookingNow } = await import("@/features/messaging/booking-send"));
    ({ releaseExpiredHolds } = await import("@/features/public-booking/holds"));
    proofs = await import("@/features/deposit-proofs/core");
    appts = await import("@/features/appointments/core");
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 4 });
    await admin`delete from tenants`;
    [{ id: T }] = await admin`insert into tenants (name, owner_name, whatsapp_instance, public_slug, public_booking_on, ai_enabled)
      values ('Studio Pix', 'Ana', 'inst-pix', 'studio-pix', true, true) returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Limpeza',60,6500) returning id`;
    [{ id: svcDeposit }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents,deposit_required) values (${T},'Peeling',60,6500,true) returning id`;
    await admin`insert into working_hours (tenant_id,weekday,opens,closes,break_start,break_end) values (${T},2,'09:00','12:00','10:30','11:00')`;
  });
  beforeEach(async () => {
    h.texts.length = 0;
    await admin`delete from deposit_proofs`;
    await admin`delete from messages`;
    await admin`delete from payments_online`;
    await admin`delete from payment_accounts`;
    await admin`delete from client_ledger`;
    await admin`delete from appointments`;
    await admin`delete from public_booking_codes`;
    await admin`delete from clients`;
    await admin`delete from service_professionals`;
    await admin`delete from professionals where tenant_id = ${T} and bond = 'rent'`;
    await admin`update tenants set deposit_mode = 'pix_key', pix_key = 'pix@studio.com', deposit_pct = 30, public_needs_ok = false, public_pay_full = false, public_deposit = false where id = ${T}`;
  });
  afterAll(async () => {
    await admin.end();
  });

  it("sinal no Pix: reserva de 2 h, sem cobrança do Mercado Pago, e o código com a chave do salão", async () => {
    const r = await book();
    const code = pixCopyPaste({ key: "pix@studio.com", name: "Studio Pix", city: null, cents: 1950 })!;
    expect(r).toEqual({
      ok: true,
      data: { status: "pending_confirmation", payUrl: null, pix: { code, amountCents: 1950, until: later(120).toISOString() } },
    });
    const a = await row();
    expect(a).toMatchObject({ status: "pending_confirmation", deposit_requested_cents: 1950 });
    expect(a.public_hold_until).toEqual(later(120));
    expect(await admin`select 1 from payments_online`).toHaveLength(0);
  });

  it("tela aberta com Mercado Pago e modo trocado para Pix antes de gravar: responde com o Pix", async () => {
    await admin`update tenants set deposit_mode = 'mercadopago' where id = ${T}`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,live_mode,expires_at) values (${T},'1','x',false,${later(100_000)})`;
    await admin`update tenants set deposit_mode = 'pix_key' where id = ${T}`;
    const r = await book();
    expect(r.ok && r.data.pix?.amountCents).toBe(1950);
  });

  it("quem aluga e tem chave própria recebe no Pix dele, mesmo com o salão no Mercado Pago", async () => {
    await admin`update tenants set deposit_mode = 'mercadopago' where id = ${T}`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,live_mode,expires_at) values (${T},'2','x',false,${later(100_000)})`;
    await admin`insert into professionals (tenant_id,display_name,position) values (${T},'Dona',0) on conflict do nothing`;
    const [leo] = await admin`insert into professionals (tenant_id,display_name,position,bond,payout_method,payout_details)
      values (${T},'Leo',9,'rent','pix','leo@pix.com') returning id`;
    await admin`insert into working_hours (tenant_id,professional_id,weekday,opens,closes) values (${T},${leo.id},2,'09:00','12:00') on conflict do nothing`;
    // Quem aluga atende os serviços próprios
    const [own] = await admin`insert into services (tenant_id,name,duration_min,price_cents,deposit_required,owner_professional_id)
      values (${T},'Cílios',60,6500,true,${leo.id}) returning id`;
    const r = await book({ serviceId: own.id, professionalId: leo.id });
    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.data.pix?.code).toBe(pixCopyPaste({ key: "leo@pix.com", name: "Leo", city: null, cents: 1950 }));
    expect(r.ok && r.data.payUrl).toBeNull();
    await admin`delete from appointments`;
    await admin`delete from services where id = ${own.id}`;
    await admin`delete from professionals where id = ${leo.id}`;
  });

  it("menos de 1 h para o horário: VALIDATION em pay, sem gravar nada", async () => {
    const r = await book({}, new Date(`${DATE}T08:10:00-03:00`));
    expect(r).toMatchObject({ ok: false, code: "VALIDATION", field: "pay" });
    expect(await admin`select 1 from appointments`).toHaveLength(0);
  });

  it("crédito do cliente já cobre o sinal: confirma na hora, sem código", async () => {
    const [c] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana','+5511911110001') returning id`;
    await admin`insert into client_ledger (tenant_id,client_id,kind,amount_cents) values (${T},${c.id},'credit_in',6500)`;
    expect(await book()).toEqual({ ok: true, data: { status: "confirmed", payUrl: null, pix: null } });
    expect(await row()).toMatchObject({ status: "confirmed", public_hold_until: null });
  });

  it("a mensagem de agendamento sai na reserva por Pix, com o prazo; na do Mercado Pago não sai", async () => {
    await book();
    expect(await sendBookingNow(T, (await row()).id, NOW)).toEqual({ ok: true });
    expect(h.texts[0]).toContain("O horário fica guardado até 14:00.");
    expect(h.texts[0]).toContain("Pix: pix@studio.com");

    h.texts.length = 0;
    await admin`delete from appointments`;
    await admin`update tenants set deposit_mode = 'mercadopago' where id = ${T}`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,live_mode,expires_at) values (${T},'3','x',false,${later(100_000)})`;
    await book();
    expect(await sendBookingNow(T, (await row()).id, NOW)).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
    expect(h.texts).toEqual([]);
  });

  it("comprovante que confere confirma o horário e tira a reserva", async () => {
    await book();
    expect(await sendProof()).toBe("confirm");
    expect(await row()).toMatchObject({ status: "confirmed", public_hold_until: null });
  });

  it("sinal marcado à mão também tira a reserva", async () => {
    await book();
    const { id } = await row();
    await withTenant(T, async (tx) => {
      const was = await appts.depositPending(tx, id);
      await appts.setPayment(tx, id, { method: "pix", amountCents: 1950 }, null);
      await appts.afterPaymentChange(tx, id, was, false, NOW);
    });
    expect(await row()).toMatchObject({ status: "confirmed", public_hold_until: null });
  });

  it("prazo vencido sem comprovante: o horário é liberado", async () => {
    await book();
    expect(await releaseExpiredHolds(later(124), null)).toEqual({ released: 0 });
    expect(await releaseExpiredHolds(later(126), null)).toEqual({ released: 1 });
    expect(await row()).toMatchObject({ status: "cancelled", public_hold_until: null });
  });

  it.each([
    ["short", { amountCents: 1000 }],
    ["unreadable", { confidence: 0.1 }],
  ])("comprovante %s esperando a pessoa segura o horário; descartado, libera na rodada seguinte", async (kind, reading) => {
    await book();
    expect(await sendProof(reading)).toBe(kind);
    expect(await releaseExpiredHolds(later(200), null)).toEqual({ released: 0 });
    expect((await row()).status).toBe("pending_confirmation");
    expect((await row()).public_hold_until).not.toBeNull();
    expect(await proofs.dismissProof(T, await openProofId(), later(201))).toEqual({ ok: true });
    expect(await releaseExpiredHolds(later(206), null)).toEqual({ released: 1 });
  });

  it("comprovante esperando não segura o horário depois que ele começou", async () => {
    await book();
    await sendProof({ amountCents: 1000 });
    expect(await releaseExpiredHolds(new Date(`${DATE}T09:01:00-03:00`), null)).toEqual({ released: 1 });
  });

  it("pedir a diferença renova as 2 h; sem reserva, não cria uma", async () => {
    await book();
    await sendProof({ amountCents: 1000 });
    expect(await proofs.requestDifference(T, await openProofId(), port, later(90))).toEqual({ ok: true });
    expect((await row()).public_hold_until).toEqual(later(210));

    await admin`delete from deposit_proofs`;
    await admin`delete from client_ledger`;
    await admin`update appointments set public_hold_until = null`;
    await sendProof({ amountCents: 1000 });
    expect(await proofs.requestDifference(T, await openProofId(), port, later(100))).toEqual({ ok: true });
    expect((await row()).public_hold_until).toBeNull();
  });
});
