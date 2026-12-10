// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-13T12:00:00-03:00"); // segunda
const addDay = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString().slice(0, 10);

d("agendamento online v2: período, pagar tudo e fila (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, svc: string;
  let withTenant: typeof import("@/db/client").withTenant;
  let savePublicSettings: typeof import("@/features/public-booking/settings").savePublicSettings;
  let loadPublicSettings: typeof import("@/features/public-booking/settings").loadPublicSettings;
  let setPublicBookingOn: typeof import("@/features/public-booking/settings").setPublicBookingOn;
  let loadPublicSlots: typeof import("@/features/public-booking/public").loadPublicSlots;
  let bookPublic: typeof import("@/features/public-booking/book").bookPublic;
  let hashTicket: typeof import("@/features/public-booking/otp-rules").hashTicket;
  const deps = { whatsappOpen: async () => true, afterBooked: async () => {} };

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    ({ savePublicSettings, loadPublicSettings, setPublicBookingOn } = await import("@/features/public-booking/settings"));
    ({ loadPublicSlots } = await import("@/features/public-booking/public"));
    ({ bookPublic } = await import("@/features/public-booking/book"));
    ({ hashTicket } = await import("@/features/public-booking/otp-rules"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name, whatsapp_instance) values ('Studio Ana', 'inst-a') returning id`;
    [{ id: B }] = await admin`insert into tenants (name, whatsapp_instance) values ('Sem Slug', 'inst-b') returning id`;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Limpeza',60,12000) returning id`;
    for (let wd = 0; wd <= 6; wd++) await admin`insert into working_hours (tenant_id,weekday,opens,closes) values (${A},${wd},'09:00','12:00')`;
  });
  afterAll(async () => admin.end());

  const save = (over: Partial<Parameters<typeof savePublicSettings>[2]> = {}) =>
    withTenant(A, (tx) =>
      savePublicSettings(tx, A, {
        on: true,
        slug: "studio-ana",
        needsOk: false,
        serviceIds: [svc],
        windowDays: 14,
        payFull: false,
        waitlistOn: true,
        ...over,
      }),
    );

  it("salva e lê windowDays/payFull/waitlistOn", async () => {
    expect(await save({ windowDays: 30, payFull: true, waitlistOn: false })).toMatchObject({ ok: true });
    const s = await withTenant(A, (tx) => loadPublicSettings(tx, A));
    expect(s).toMatchObject({ windowDays: 30, payFull: true, waitlistOn: false, payOnline: false, waitlistCount: 0 });
  });

  it("windowDays fora de 7/14/30 vira VALIDATION", async () => {
    expect(await save({ windowDays: 10 as 7 })).toMatchObject({ ok: false, code: "VALIDATION", field: "windowDays" });
  });

  it("payFull com needsOk true é gravado como false", async () => {
    expect(await save({ needsOk: true, payFull: true })).toMatchObject({ ok: true });
    const s = await withTenant(A, (tx) => loadPublicSettings(tx, A));
    expect(s).toMatchObject({ needsOk: true, payFull: false });
  });

  it("payOnline exige Mercado Pago e conta ativa; waitlistCount conta só 'waiting'", async () => {
    await admin`update tenants set deposit_mode = 'mercadopago' where id = ${A}`;
    expect((await withTenant(A, (tx) => loadPublicSettings(tx, A))).payOnline).toBe(false);
    await admin`insert into payment_accounts (tenant_id, mp_user_id, access_token, live_mode, expires_at, status)
      values (${A}, 'mp-1', 'x', false, now() + interval '1 day', 'active')`;
    expect((await withTenant(A, (tx) => loadPublicSettings(tx, A))).payOnline).toBe(true);
    await admin`update payment_accounts set status = 'revoked' where tenant_id = ${A}`;
    expect((await withTenant(A, (tx) => loadPublicSettings(tx, A))).payOnline).toBe(false);
    const [c] = await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Maria','+5511977774444') returning id`;
    await admin`insert into waitlist_entries (tenant_id, client_id, service_ids, status, expires_at)
      values (${A}, ${c.id}, ${[svc]}, 'waiting', now() + interval '10 days'), (${A}, ${c.id}, ${[svc]}, 'removed', now() + interval '10 days')`;
    expect((await withTenant(A, (tx) => loadPublicSettings(tx, A))).waitlistCount).toBe(1);
  });

  it("loadPublicSlots respeita a janela", async () => {
    await save({ windowDays: 7 });
    const short = await loadPublicSlots("studio-ana", svc, addDay(0), NOW);
    expect(short!.length).toBeGreaterThan(0);
    expect(short!.every((d) => d.date <= addDay(6))).toBe(true);
    await save({ windowDays: 30 });
    const long = await loadPublicSlots("studio-ana", svc, addDay(0), NOW);
    expect(long!.some((d) => d.date === addDay(20))).toBe(true);
  });

  it("bookPublic fora da janela vira SLOT_TAKEN", async () => {
    await save({ windowDays: 7 });
    const ticket = "tk-window";
    await admin`insert into public_booking_codes (tenant_id, phone_e164, code_hash, expires_at, used_at, ticket_hash, ticket_expires_at)
      values (${A}, '+5511911110001', 'x', ${new Date(NOW.getTime() + 600_000)}, ${NOW}, ${hashTicket(ticket)}, ${new Date(NOW.getTime() + 900_000)})`;
    const r = await bookPublic("studio-ana", { ticket, serviceId: svc, date: addDay(10), time: "09:00", name: "Ana" }, NOW, deps);
    expect(r).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
  });

  it("setPublicBookingOn liga sem apagar o endereço e falha sem endereço", async () => {
    await save({ on: false });
    expect(await withTenant(A, (tx) => setPublicBookingOn(tx, A, true))).toMatchObject({ ok: true });
    const s = await withTenant(A, (tx) => loadPublicSettings(tx, A));
    expect(s).toMatchObject({ on: true, slug: "studio-ana" });
    expect(await withTenant(A, (tx) => setPublicBookingOn(tx, A, false))).toMatchObject({ ok: true });
    expect((await withTenant(A, (tx) => loadPublicSettings(tx, A))).slug).toBe("studio-ana");
    expect(await withTenant(B, (tx) => setPublicBookingOn(tx, B, true))).toMatchObject({ ok: false, code: "VALIDATION", field: "slug" });
  });
});
