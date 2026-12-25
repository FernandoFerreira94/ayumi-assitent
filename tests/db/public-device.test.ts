// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-13T12:00:00-03:00"); // segunda
const DATE = "2030-05-14"; // terça: 09:00-12:00
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);
const DAY = 86_400_000;

d("agendamento online: lembrar o celular (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, svc: string;
  let verifyCode: typeof import("@/features/public-booking/otp").verifyCode;
  let bookPublic: typeof import("@/features/public-booking/book").bookPublic;
  let identity: typeof import("@/features/public-booking/identity");
  let withTenant: typeof import("@/db/client").withTenant;
  let hashTicket: typeof import("@/features/public-booking/otp-rules").hashTicket;
  const deps = { whatsappOpen: async () => true, afterBooked: async () => {} };

  async function codeFor(phone: string) {
    const { hashCode } = await import("@/features/public-booking/otp-rules");
    await admin`insert into public_booking_codes (tenant_id, phone_e164, code_hash, expires_at) values (${A}, ${phone}, ${hashCode(A, phone, "123456")}, ${later(10)})`;
  }

  beforeAll(async () => {
    ({ verifyCode } = await import("@/features/public-booking/otp"));
    ({ bookPublic } = await import("@/features/public-booking/book"));
    identity = await import("@/features/public-booking/identity");
    ({ withTenant } = await import("@/db/client"));
    ({ hashTicket } = await import("@/features/public-booking/otp-rules"));
    admin = postgres(url!, { max: 4 });
    await admin`delete from tenants`;
    [{ id: A }] =
      await admin`insert into tenants (name, whatsapp_instance, public_slug, public_booking_on) values ('Studio Ana', 'inst-a', 'studio-ana', true) returning id`;
    [{ id: B }] =
      await admin`insert into tenants (name, whatsapp_instance, public_slug, public_booking_on) values ('Studio Bia', 'inst-b', 'studio-bia', true) returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Limpeza de pele',60,12000) returning id`;
    await admin`insert into working_hours (tenant_id,weekday,opens,closes,break_start,break_end) values (${A},2,'09:00','12:00','10:30','11:00')`;
  });
  beforeEach(async () => {
    await admin`delete from public_booking_devices`;
    await admin`delete from appointments`;
    await admin`delete from public_booking_codes`;
    await admin`delete from clients`;
  });
  afterAll(async () => {
    await admin.end();
  });

  it("verifyCode com remember devolve deviceToken e grava só o hash", async () => {
    await codeFor("+5511911110001");
    const r = await verifyCode("studio-ana", "11 91111-0001", "123456", NOW, { remember: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const token = r.data.deviceToken!;
    expect(token.length).toBeGreaterThanOrEqual(32);
    const rows = await admin`select token_hash, phone_e164, expires_at from public_booking_devices`;
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).toBe(hashTicket(token));
    expect(rows[0].token_hash).not.toBe(token);
    expect(rows[0].phone_e164).toBe("+5511911110001");
    expect(new Date(rows[0].expires_at).getTime()).toBe(NOW.getTime() + identity.DEVICE_DAYS * DAY);
  });

  it("verifyCode sem remember não cria aparelho (deviceToken null)", async () => {
    await codeFor("+5511911110001");
    const r = await verifyCode("studio-ana", "11 91111-0001", "123456", NOW);
    expect(r).toMatchObject({ ok: true, data: { deviceToken: null } });
    expect(await admin`select 1 from public_booking_devices`).toHaveLength(0);
  });

  it("deviceIdentity acha o telefone e atualiza last_used_at", async () => {
    const token = await withTenant(A, (tx) => identity.createDevice(tx, A, "+5511911110001", NOW));
    expect(await withTenant(A, (tx) => identity.deviceIdentity(tx, A, token, later(5)))).toEqual({ phone: "+5511911110001" });
    const [row] = await admin`select last_used_at from public_booking_devices`;
    expect(new Date(row.last_used_at).getTime()).toBe(later(5).getTime());
  });

  it("deviceIdentity com token de outro estabelecimento → null", async () => {
    const token = await withTenant(A, (tx) => identity.createDevice(tx, A, "+5511911110001", NOW));
    expect(await withTenant(B, (tx) => identity.deviceIdentity(tx, B, token, later(1)))).toBeNull();
    expect(await withTenant(A, (tx) => identity.deviceIdentity(tx, A, "lixo", later(1)))).toBeNull();
  });

  it("vencido → null", async () => {
    const token = await withTenant(A, (tx) => identity.createDevice(tx, A, "+5511911110001", NOW));
    const after = new Date(NOW.getTime() + identity.DEVICE_DAYS * DAY + 1000);
    expect(await withTenant(A, (tx) => identity.deviceIdentity(tx, A, token, after))).toBeNull();
  });

  it("createDevice apaga os aparelhos vencidos do estabelecimento (e só dele)", async () => {
    await withTenant(A, (tx) => identity.createDevice(tx, A, "+5511911110001", NOW));
    await withTenant(B, (tx) => identity.createDevice(tx, B, "+5511911110002", NOW));
    const later = new Date(NOW.getTime() + identity.DEVICE_DAYS * DAY + 1000);
    await withTenant(A, (tx) => identity.createDevice(tx, A, "+5511911110003", later));
    const rows = await admin`select tenant_id, phone_e164 from public_booking_devices order by phone_e164`;
    expect(rows.map((r) => r.phone_e164)).toEqual(["+5511911110002", "+5511911110003"]);
  });

  it("bookPublic com device agenda e pode agendar de novo com o mesmo device", async () => {
    const token = await withTenant(A, (tx) => identity.createDevice(tx, A, "+5511911110001", NOW));
    const go = (time: string) => bookPublic("studio-ana", { device: token, serviceId: svc, date: DATE, time, name: "Ana Nova" }, NOW, deps);
    expect(await go("09:00")).toEqual({ ok: true, data: { status: "confirmed", payUrl: null, pix: null } });
    expect(await go("11:00")).toEqual({ ok: true, data: { status: "confirmed", payUrl: null, pix: null } });
    expect(await admin`select 1 from appointments`).toHaveLength(2);
    expect(await admin`select 1 from clients`).toHaveLength(1);
  });

  it("bookPublic com device inválido → TICKET_INVALID", async () => {
    const r = await bookPublic("studio-ana", { device: "nao-existe", serviceId: svc, date: DATE, time: "09:00", name: "X" }, NOW, deps);
    expect(r).toMatchObject({ ok: false, code: "TICKET_INVALID" });
    const none = await bookPublic("studio-ana", { serviceId: svc, date: DATE, time: "09:00", name: "X" }, NOW, deps);
    expect(none).toMatchObject({ ok: false, code: "TICKET_INVALID" });
  });

  it("forgetDevice → deviceIdentity null", async () => {
    const token = await withTenant(A, (tx) => identity.createDevice(tx, A, "+5511911110001", NOW));
    await withTenant(A, (tx) => identity.forgetDevice(tx, A, token));
    expect(await withTenant(A, (tx) => identity.deviceIdentity(tx, A, token, later(1)))).toBeNull();
    expect(identity.deviceCookieName("studio-ana")).toBe("bb_s_studio-ana");
  });
});
