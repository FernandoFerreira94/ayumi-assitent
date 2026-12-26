// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ tenantId: "", role: "owner", wa: "open" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/shell/status", () => ({ whatsappState: async () => h.wa }));
vi.mock("@/lib/tenant", () => {
  const me = async () => ({ tenantId: h.tenantId, userId: "u1", userName: "Ana", role: h.role, professionalId: null });
  return { requireTenant: me, requireWritableTenant: me };
});
vi.mock("@/lib/writable", () => ({
  writableOrReadOnly: async () => ({ ok: true, tenantId: h.tenantId, userId: "u1", userName: "Ana", role: h.role, professionalId: null }),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("agendamento online: ajustes que salvam sozinhos (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, s1: string, s2: string, sB: string;
  let actions: typeof import("@/features/public-booking/actions");
  let pay: typeof import("@/features/payments/actions");
  let view: typeof import("@/features/public-booking/online-view");
  let withTenant: typeof import("@/db/client").withTenant;

  const tenant = async () =>
    (await admin`select public_booking_on as on, public_slug as slug, public_needs_ok as needs_ok, public_window_days as days,
      public_pay_full as pay_full, public_deposit as deposit, public_waitlist_on as waitlist, deposit_mode as mode, deposit_pct as pct, pix_key
      from tenants where id = ${A}`)[0];
  const visible = async () => (await admin`select id from services where public_visible and tenant_id in (${A}, ${B}) order by name`).map((r) => r.id);
  const load = () => withTenant(A, (tx) => view.loadOnlineView(tx, A));

  beforeAll(async () => {
    ({ withTenant } = await import("@/db/client"));
    actions = await import("@/features/public-booking/actions");
    pay = await import("@/features/payments/actions");
    view = await import("@/features/public-booking/online-view");
    admin = postgres(url!, { max: 2 });
  });
  afterAll(async () => admin.end());

  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    [{ id: A }] = await admin`insert into tenants (name, whatsapp_instance) values ('Studio da Maria', 'inst-a') returning id`;
    [{ id: B }] = await admin`insert into tenants (name, public_slug) values ('Outro', 'ocupado') returning id`;
    [{ id: s1 }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'A',60,100) returning id`;
    [{ id: s2 }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'B',60,100) returning id`;
    [{ id: sB }] = await admin`insert into services (tenant_id,name,duration_min,price_cents,public_visible) values (${B},'C',60,100,true) returning id`;
    Object.assign(h, { tenantId: A, role: "owner", wa: "open" });
  });

  it("um ajuste grava só ele", async () => {
    await admin`update tenants set public_pay_full = true, public_deposit = true where id = ${A}`;
    await admin`update services set public_visible = true where id = ${s1}`;
    await admin`update services set public_visible = false where id = ${s2}`;
    expect(await actions.updatePublicSettingsAction({ needsOk: true })).toMatchObject({ ok: true });
    expect(await tenant()).toMatchObject({ needs_ok: true, pay_full: true, deposit: true });
    expect(await visible()).toEqual([s1, sB]);
  });

  it("dois ajustes em paralelo gravam os dois", async () => {
    await Promise.all([actions.updatePublicSettingsAction({ windowDays: 30 }), actions.updatePublicSettingsAction({ waitlistOn: false })]);
    expect(await tenant()).toMatchObject({ days: 30, waitlist: false });
  });

  it("serviço de outro estabelecimento não muda nada", async () => {
    expect(await actions.updatePublicSettingsAction({ serviceIds: [s2, sB] })).toMatchObject({ ok: true });
    expect(await visible()).toEqual([s2, sB]);
    await actions.updatePublicSettingsAction({ serviceIds: [] });
    expect(await visible()).toEqual([sB]);
  });

  it("endereço ocupado, reservado ou curto é recusado", async () => {
    expect(await actions.updatePublicSettingsAction({ slug: "ocupado" })).toMatchObject({ ok: false, code: "SLUG_TAKEN" });
    expect(await actions.updatePublicSettingsAction({ slug: "admin" })).toMatchObject({ ok: false, code: "SLUG_RESERVED" });
    expect(await actions.updatePublicSettingsAction({ slug: "" })).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await actions.updatePublicSettingsAction({ slug: "Studio Ána" })).toMatchObject({ ok: true });
    expect((await tenant()).slug).toBe("studio-ana");
  });

  it("ligar grava endereço e chave juntos e confere o WhatsApp", async () => {
    h.wa = "other";
    expect(await actions.turnOnPublicBookingAction("studio-da-maria")).toMatchObject({ ok: false, code: "WHATSAPP_REQUIRED" });
    expect(await tenant()).toMatchObject({ on: false, slug: null });
    h.wa = "open";
    expect(await actions.turnOnPublicBookingAction("ocupado")).toMatchObject({ ok: false, code: "SLUG_TAKEN" });
    expect((await tenant()).on).toBe(false);
    expect(await actions.turnOnPublicBookingAction("studio-da-maria")).toMatchObject({ ok: true });
    expect(await tenant()).toMatchObject({ on: true, slug: "studio-da-maria" });
  });

  it("chave Pix: inválida não mexe no modo; válida grava e passa a ser o meio em uso", async () => {
    await admin`update tenants set deposit_mode = 'mercadopago' where id = ${A}`;
    expect(await pay.savePixKeyAction("abc")).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(await tenant()).toMatchObject({ mode: "mercadopago", pix_key: null });
    expect(await pay.savePixKeyAction(" maria@studio.com ")).toMatchObject({ ok: true });
    expect(await tenant()).toMatchObject({ mode: "pix_key", pix_key: "maria@studio.com" });
    expect(await load()).toMatchObject({ inUse: "pix", pixMasked: "m•••@studio.com" });
  });

  it("valor do sinal: inteiro dentro do que o banco aceita (5 a 100)", async () => {
    expect(await pay.setDepositPctAction(40)).toMatchObject({ ok: true });
    expect((await tenant()).pct).toBe(40);
    for (const bad of [0, 4, 101, 30.5]) expect(await pay.setDepositPctAction(bad)).toMatchObject({ ok: false, code: "VALIDATION" });
    expect((await tenant()).pct).toBe(40);
  });

  it("sem permissão nada muda", async () => {
    h.role = "professional";
    for (const res of [
      await actions.updatePublicSettingsAction({ needsOk: true }),
      await actions.turnOnPublicBookingAction("studio-x"),
      await pay.savePixKeyAction("maria@studio.com"),
      await pay.setDepositPctAction(50),
    ])
      expect(res).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await tenant()).toMatchObject({ needs_ok: false, slug: null, pix_key: null, pct: 30 });
  });

  it("a tela nasce com o endereço sugerido livre, sem meio em uso", async () => {
    expect(await load()).toMatchObject({ slug: null, suggestedSlug: "studio-da-maria", inUse: null, account: null, pixMasked: null, deposit: false, depositPct: 30, acceptCard: true });
    await admin`update tenants set public_slug = 'studio-da-maria' where id = ${B}`;
    expect((await load()).suggestedSlug).toBe("studio-da-maria-2");
  });
});
