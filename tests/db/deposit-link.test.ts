// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as string[]);
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => ({
    sendText: async (_to: string, text: string) => {
      sent.push(text);
      return { id: `dl${sent.length}` };
    },
  }),
}));
const session = vi.hoisted(() => ({ tenantId: "" }));
vi.mock("@/lib/tenant", () => ({ requireTenant: async () => ({ tenantId: session.tenantId, userId: null }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("agendar com link do pagamento agendado (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string;
  let actions: typeof import("@/features/appointments/actions");
  let dates: typeof import("@/lib/dates");

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    actions = await import("@/features/appointments/actions");
    dates = await import("@/lib/dates");
    admin = postgres(url!, { max: 1 });
  });
  beforeEach(async () => {
    sent.length = 0;
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, deposit_mode, whatsapp_instance, pix_key) values ('Studio Link','mercadopago','link','chave@pix.com') returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Gel',60,10000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977771111') returning id`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,refresh_token,public_key,live_mode,expires_at)
      values (${T},'777','TEST-token','TG-r','TEST-pk',false,${new Date(Date.now() + 100 * 86_400_000)})`;
    session.tenantId = T;
  });
  afterAll(async () => {
    delete process.env.MP_ENABLED;
    await admin.end();
  });

  const day = (n: number) => dates.addDays(dates.todayStr(), n);
  const form = (over: Record<string, string>) => {
    const fd = new FormData();
    const base: Record<string, string> = {
      clientId: C,
      serviceIds: S,
      date: day(10),
      time: "14:00",
      paid: "request",
      depositAmount: "30,00",
      ...over,
    };
    for (const [k, v] of Object.entries(base)) fd.set(k, v);
    return fd;
  };
  const row = async () =>
    (await admin`select id, deposit_link_at, deposit_requested_cents from appointments where tenant_id = ${T}`)[0];

  it("agendar com link agendado grava deposit_link_at e não abre cobrança", async () => {
    const r = await actions.createAppointment(null, form({ depositLinkDate: day(3), depositLinkTime: "09:00" }));
    expect(r.ok).toBe(true);
    const a = await row();
    expect(a.deposit_requested_cents).toBe(3000);
    expect(new Date(a.deposit_link_at).toISOString()).toBe(dates.toInstant(day(3), "09:00").toISOString());
    expect(Number((await admin`select count(*) from payments_online`)[0].count)).toBe(0);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/chega na \p{L}{3}, \d{1,2}\/\d{2}\./u);
    expect(sent[0]).not.toContain("Pix:");
    expect(sent[0]).not.toContain("/p/");
  });

  it("sem link agendado continua mandando o link na hora", async () => {
    const r = await actions.createAppointment(null, form({}));
    expect(r.ok).toBe(true);
    expect((await row()).deposit_link_at).toBeNull();
    expect(Number((await admin`select count(*) from payments_online`)[0].count)).toBe(1);
    expect(sent[0]).toContain("/p/");
  });

  it("mensagem de agendamento desligada na Central: nada sai agora", async () => {
    await admin`update tenants set booking_notice = false where id = ${T}`;
    const r = await actions.createAppointment(null, form({ depositLinkDate: day(3), depositLinkTime: "09:00" }));
    expect(r.ok).toBe(true);
    expect(sent).toHaveLength(0);
    expect((await row()).deposit_link_at).not.toBeNull();
  });

  it("data no dia do horário (ou depois) → VALIDATION em depositLinkDate", async () => {
    for (const date of [day(10), day(11)]) {
      expect(
        await actions.createAppointment(null, form({ depositLinkDate: date, depositLinkTime: "09:00" })),
      ).toMatchObject({ ok: false, code: "VALIDATION", field: "depositLinkDate" });
    }
    expect((await admin`select id from appointments`).length).toBe(0);
  });

  it("reenvio com a hora do link já passada manda a cobrança e não deixa o worker mandar de novo", async () => {
    await actions.createAppointment(null, form({ depositLinkDate: day(3), depositLinkTime: "09:00" }));
    sent.length = 0;
    await admin`update appointments set deposit_link_at = ${new Date(Date.now() - 60_000)} where tenant_id = ${T}`;
    const send = await import("@/features/messaging/booking-send");
    const [{ id }] = await admin`select id from appointments where tenant_id = ${T}`;
    expect(await send.sendBookingNow(T, id)).toMatchObject({ ok: true });
    expect(sent[0]).toContain("/p/");
    const [a] = await admin`select deposit_link_at, deposit_link_sent_at from appointments where id = ${id}`;
    expect(a.deposit_link_at).toBeNull();
    expect(a.deposit_link_sent_at).not.toBeNull();
  });

  it("reenvio com a hora do link no futuro não mexe no agendamento do link", async () => {
    await actions.createAppointment(null, form({ depositLinkDate: day(3), depositLinkTime: "09:00" }));
    sent.length = 0;
    const send = await import("@/features/messaging/booking-send");
    const [{ id }] = await admin`select id from appointments where tenant_id = ${T}`;
    expect(await send.sendBookingNow(T, id)).toMatchObject({ ok: true });
    expect(sent[0]).not.toContain("/p/");
    const [a] = await admin`select deposit_link_at, deposit_link_sent_at from appointments where id = ${id}`;
    expect(a.deposit_link_at).not.toBeNull();
    expect(a.deposit_link_sent_at).toBeNull();
  });

  it("a prévia da Central avisa o dia do link, como a mensagem que sai", async () => {
    await actions.createAppointment(null, form({ depositLinkDate: day(3), depositLinkTime: "09:00" }));
    const send = await import("@/features/messaging/booking-send");
    const [{ id }] = await admin`select id from appointments where tenant_id = ${T}`;
    const preview = await send.bookingPreview(T, id);
    expect(preview).toMatch(/chega na \p{L}{3}, \d{1,2}\/\d{2}\./u);
    expect(preview).not.toContain("/p/");
  });

  it("sem pedido ao cliente, os campos do link são ignorados", async () => {
    const r = await actions.createAppointment(
      null,
      form({ paid: "deposit", depositLinkDate: day(3), depositLinkTime: "09:00" }),
    );
    expect(r.ok).toBe(true);
    expect((await row()).deposit_link_at).toBeNull();
  });
});
