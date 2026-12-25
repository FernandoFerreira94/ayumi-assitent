// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-13T12:00:00-03:00"); // segunda
const DATE = "2030-05-14"; // terça: 09:00-12:00, pausa 10:30-11:00
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);

d("agendamento online: pagar adiantado pelo link (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, svc: string, svcDeposit: string;
  let bookPublic: typeof import("@/features/public-booking/book").bookPublic;
  let hashTicket: typeof import("@/features/public-booking/otp-rules").hashTicket;
  let sendBookingNow: typeof import("@/features/messaging/booking-send").sendBookingNow;
  let loadPublicPage: typeof import("@/features/public-booking/public").loadPublicPage;
  let loadPublicSlots: typeof import("@/features/public-booking/public").loadPublicSlots;
  const deps = { whatsappOpen: async () => true, afterBooked: async () => {} };
  let n = 0;
  async function ticketFor(phone: string, ttlMin = 15) {
    const ticket = `tk-${++n}-${Math.random().toString(36).slice(2)}`;
    await admin`insert into public_booking_codes (tenant_id, phone_e164, code_hash, expires_at, used_at, ticket_hash, ticket_expires_at)
      values (${A}, ${phone}, 'x', ${later(10)}, ${NOW}, ${hashTicket(ticket)}, ${later(ttlMin)})`;
    return ticket;
  }
  const book = async (over: Record<string, unknown> = {}, phone = "+5511911110001") =>
    bookPublic("studio-ana", { ticket: await ticketFor(phone), serviceId: svc, date: DATE, time: "09:00", name: "Ana Nova", ...over }, NOW, deps);

  beforeAll(async () => {
    ({ bookPublic } = await import("@/features/public-booking/book"));
    ({ hashTicket } = await import("@/features/public-booking/otp-rules"));
    ({ sendBookingNow } = await import("@/features/messaging/booking-send"));
    ({ loadPublicPage, loadPublicSlots } = await import("@/features/public-booking/public"));
    admin = postgres(url!, { max: 4 });
    await admin`delete from tenants`;
    [{ id: A }] = await admin`insert into tenants (name, whatsapp_instance, public_slug, public_booking_on, deposit_mode, deposit_pct)
      values ('Studio Ana', 'inst-a', 'studio-ana', true, 'mercadopago', 30) returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Limpeza de pele',60,6500) returning id`;
    [{ id: svcDeposit }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents,deposit_required) values (${A},'Peeling',60,6500,true) returning id`;
    await admin`insert into working_hours (tenant_id,weekday,opens,closes,break_start,break_end) values (${A},2,'09:00','12:00','10:30','11:00')`;
  });
  beforeEach(async () => {
    await admin`delete from payments_online`;
    await admin`delete from appointments`;
    await admin`delete from public_booking_codes`;
    await admin`delete from clients`;
    await admin`delete from payment_accounts`;
    await admin`update tenants set public_pay_full = true, public_needs_ok = false, deposit_mode = 'mercadopago', deposit_pct = 30 where id = ${A}`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,refresh_token,live_mode,expires_at)
      values (${A},'777','TEST-token','TG-r',false,${new Date(NOW.getTime() + 100 * 86_400_000)})`;
  });
  afterAll(async () => {
    await admin.end();
  });

  it("pagar tudo: pending + reserva de 30 min + cobrança aberta de 6500 válida por até 30 min + payUrl", async () => {
    const r = await book({ pay: "full" });
    expect(r).toMatchObject({ ok: true, data: { status: "pending_confirmation", payUrl: expect.stringContaining("/p/") } });
    const [a] = await admin`select status, public_hold_until, deposit_requested_cents from appointments`;
    expect(a.status).toBe("pending_confirmation");
    expect(a.deposit_requested_cents).toBe(6500);
    expect(a.public_hold_until.getTime()).toBe(later(30).getTime());
    const [c] = await admin`select amount_cents, status, expires_at from payments_online`;
    expect(c).toMatchObject({ amount_cents: 6500, status: "open" });
    expect(c.expires_at.getTime()).toBeLessThanOrEqual(later(30).getTime());
  });

  it("limite por cliente: com reserva aberta o 2º pagar-agora é PUBLIC_LIMIT, mas agendar no atendimento passa", async () => {
    const phone = "+5511911110077";
    expect((await book({ pay: "full" }, phone)).ok).toBe(true);
    expect(await book({ pay: "full", time: "11:00" }, phone)).toMatchObject({ ok: false, code: "PUBLIC_LIMIT" });
    expect(await book({ pay: "deposit", time: "11:00", serviceId: svcDeposit }, phone)).toMatchObject({ ok: false, code: "PUBLIC_LIMIT" });
    expect(await admin`select 1 from appointments`).toHaveLength(1);
    expect((await book({ time: "11:00" }, phone)).ok).toBe(true);
    // outra cliente não é afetada
    expect((await book({ pay: "full", date: "2030-05-21" }, "+5511911110078")).ok).toBe(true);
    // reserva vencida (ou paga: hold zerado) não trava mais
    await admin`update appointments set public_hold_until = null`;
    expect((await book({ pay: "full", date: "2030-05-21", time: "11:00" }, phone)).ok).toBe(true);
  });

  it("limite por cliente: 3 horários vivos pelo link; o 4º é PUBLIC_LIMIT; cancelado e passado não contam", async () => {
    const phone = "+5511911110079";
    for (const [date, time] of [[DATE, "09:00"], [DATE, "11:00"], ["2030-05-21", "09:00"]] as const) {
      expect((await book({ date, time }, phone)).ok).toBe(true);
    }
    expect(await book({ date: "2030-05-21", time: "11:00" }, phone)).toMatchObject({ ok: false, code: "PUBLIC_LIMIT" });
    expect(await admin`select 1 from appointments`).toHaveLength(3);
    await admin`update appointments set status = 'cancelled' where starts_at < ${`2030-05-14 10:00-03`}`;
    expect((await book({ date: "2030-05-21", time: "11:00" }, phone)).ok).toBe(true);
    // horário já passado não conta
    await admin`update appointments set starts_at = starts_at - interval '30 days', ends_at = ends_at - interval '30 days' where status <> 'cancelled' and starts_at < ${`2030-05-20`}`;
    expect((await book({ date: DATE, time: "09:00" }, phone)).ok).toBe(true);
  });

  it("sinal em serviço com sinal: 30% de 6500 = 1950", async () => {
    const r = await book({ pay: "deposit", serviceId: svcDeposit });
    expect(r.ok && r.data.payUrl).toBeTruthy();
    const [c] = await admin`select amount_cents from payments_online`;
    expect(c.amount_cents).toBe(1950);
  });

  it("local (padrão): confirmado, sem reserva nem cobrança", async () => {
    expect(await book()).toEqual({ ok: true, data: { status: "confirmed", payUrl: null, pix: null } });
    const [a] = await admin`select public_hold_until from appointments`;
    expect(a.public_hold_until).toBeNull();
    expect(await admin`select 1 from payments_online`).toHaveLength(0);
  });

  it("pagar tudo sem a opção ligada: VALIDATION; sinal sem Mercado Pago: NEEDS_WHATSAPP", async () => {
    await admin`update tenants set public_pay_full = false where id = ${A}`;
    expect(await book({ pay: "full" })).toMatchObject({ ok: false, code: "VALIDATION" });
    await admin`delete from payment_accounts`;
    expect(await book({ pay: "deposit", serviceId: svcDeposit })).toMatchObject({ ok: false, code: "NEEDS_WHATSAPP" });
    expect(await book({ serviceId: svcDeposit })).toMatchObject({ ok: false, code: "NEEDS_WHATSAPP" });
    expect(await admin`select 1 from appointments`).toHaveLength(0);
  });

  it("serviço com sinal sem escolher como pagar: VALIDATION (local não é opção)", async () => {
    expect(await book({ serviceId: svcDeposit })).toMatchObject({ ok: false, code: "VALIDATION" });
  });

  it("horário reservado esperando pagamento: o 2º cliente recebe SLOT_TAKEN", async () => {
    expect((await book({ pay: "full" })).ok).toBe(true);
    expect(await book({ pay: "full" }, "+5511911110002")).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
  });

  it("sem cobrança possível (horário a menos de 2 h): PAY_LINK_OFF e nada fica gravado", async () => {
    const r = await bookPublic(
      "studio-ana",
      { ticket: await ticketFor("+5511911110003", 24 * 60), serviceId: svc, date: DATE, time: "09:00", name: "Ana", pay: "full" },
      new Date("2030-05-14T07:00:00-03:00"),
      deps,
    );
    expect(r).toMatchObject({ ok: false, code: "PAY_LINK_OFF" });
    expect(await admin`select 1 from appointments`).toHaveLength(0);
  });

  it("sendBookingNow com reserva em andamento não envia", async () => {
    await book({ pay: "full" });
    const [a] = await admin`select id from appointments`;
    expect(await sendBookingNow(A, a.id, NOW)).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
  });

  it("página e horários: serviço com sinal só aparece/agenda quando há pagamento online", async () => {
    const page = await loadPublicPage("studio-ana", NOW);
    expect(page!.services.find((s) => s.id === svc)).toMatchObject({ payOptions: ["local", "full"], depositCents: 1950 });
    expect(page!.services.find((s) => s.id === svcDeposit)).toMatchObject({ payOptions: ["deposit", "full"], depositCents: 1950 });
    expect(await loadPublicSlots("studio-ana", svcDeposit, DATE, NOW)).not.toBeNull();
    await admin`delete from payment_accounts`;
    const off = await loadPublicPage("studio-ana", NOW);
    expect(off!.services.find((s) => s.id === svcDeposit)).toMatchObject({ payOptions: [] });
    expect(await loadPublicSlots("studio-ana", svcDeposit, DATE, NOW)).toBeNull();
    expect(await loadPublicSlots("studio-ana", svc, DATE, NOW)).not.toBeNull();
  });
});
