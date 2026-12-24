// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-13T12:00:00-03:00"); // segunda
const DATE = "2030-05-14"; // terça: 09:00-12:00

d("link público: escolher o profissional (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, other: string, ana: string, bia: string, leo: string, foreign: string, svc: string, own: string;
  let bookPublic: typeof import("@/features/public-booking/book").bookPublic;
  let loadPublicPage: typeof import("@/features/public-booking/public").loadPublicPage;
  let loadPublicSlots: typeof import("@/features/public-booking/public").loadPublicSlots;
  let hashTicket: typeof import("@/features/public-booking/otp-rules").hashTicket;
  const deps = { whatsappOpen: async () => true, afterBooked: async () => {} };
  let n = 0;

  /** Agenda pelo link com um cliente novo a cada chamada. */
  async function book(over: { time?: string; professionalId?: string; serviceId?: string; pay?: "deposit" | "full" } = {}) {
    const ticket = `team-${++n}-${Math.random()}`;
    await admin`insert into public_booking_codes (tenant_id, phone_e164, code_hash, expires_at, used_at, ticket_hash, ticket_expires_at)
      values (${T}, ${`+55119222200${String(n).padStart(2, "0")}`}, 'x', ${new Date(NOW.getTime() + 600_000)}, ${NOW}, ${hashTicket(ticket)}, ${new Date(NOW.getTime() + 900_000)})`;
    return bookPublic("studio-time", { ticket, serviceId: svc, date: DATE, time: "09:00", name: `Cliente ${n}`, ...over }, NOW, deps);
  }
  const appts = () => admin`select professional_id, price_cents, ends_at - starts_at = interval '90 min' as long, deposit_requested_cents from appointments order by created_at`;
  const slots = async (pro?: string) => (await loadPublicSlots("studio-time", svc, DATE, NOW, pro))?.find((x) => x.date === DATE);

  beforeAll(async () => {
    process.env.MP_ENABLED = "true";
    process.env.BETTER_AUTH_URL = "https://app.teste";
    ({ bookPublic } = await import("@/features/public-booking/book"));
    ({ loadPublicPage, loadPublicSlots } = await import("@/features/public-booking/public"));
    ({ hashTicket } = await import("@/features/public-booking/otp-rules"));
    admin = postgres(url!, { max: 2 });
  });
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_instance, public_slug, public_booking_on, deposit_pct) values ('Studio', 'inst-t', 'studio-time', true, 50) returning id`;
    [{ id: other }] = await admin`insert into tenants (name) values ('Outro') returning id`;
    const pro = async (tenant: string, name: string, position: number, bond = "partner") =>
      (await admin`insert into professionals (tenant_id, display_name, position, bond) values (${tenant}, ${name}, ${position}, ${bond}) returning id`)[0].id as string;
    ana = await pro(T, "Ana", 0);
    bia = await pro(T, "Bia", 1);
    leo = await pro(T, "Leo", 2, "rent");
    foreign = await pro(other, "Intrusa", 0);
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: own }] = await admin`insert into services (tenant_id,name,duration_min,price_cents,owner_professional_id) values (${T},'Tatuagem',60,30000,${leo}) returning id`;
    // Bia cobra mais e leva mais tempo
    await admin`insert into service_professionals (tenant_id, service_id, professional_id, price_cents, duration_min) values (${T},${svc},${bia},12000,90)`;
    for (const p of [ana, bia, leo])
      await admin`insert into working_hours (tenant_id,professional_id,weekday,opens,closes) values (${T},${p},2,'09:00','12:00')`;
  });
  afterAll(async () => admin.end());

  it("a página traz quem faz cada serviço, com preço, tempo e sinal de cada um", async () => {
    const page = await loadPublicPage("studio-time", NOW);
    expect(page!.services.find((s) => s.id === svc)!.pros).toEqual([
      { id: ana, name: "Ana", priceCents: 8000, durationMin: 60, depositCents: 4000 },
      { id: bia, name: "Bia", priceCents: 12000, durationMin: 90, depositCents: 6000 },
    ]);
    expect(page!.services.find((s) => s.id === own)!.pros.map((p) => p.name)).toEqual(["Leo"]);
  });

  it("serviço que ninguém ativo faz sai do link", async () => {
    await admin`update professionals set active = false where id = ${leo}`;
    expect((await loadPublicPage("studio-time", NOW))!.services.map((s) => s.name)).toEqual(["Corte"]);
    expect(await loadPublicSlots("studio-time", own, DATE, NOW)).toBeNull();
    expect(await book({ serviceId: own })).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("uma pessoa só: sem escolha e resposta igual à de sempre", async () => {
    await admin`update professionals set active = false where id in ${admin([bia, leo])}`;
    expect((await loadPublicPage("studio-time", NOW))!.services.every((s) => s.pros.length === 0)).toBe(true);
    expect(Object.keys((await slots())!).sort()).toEqual(["date", "times"]);
    expect(await book()).toMatchObject({ ok: true });
    expect(await appts()).toMatchObject([{ professional_id: ana, price_cents: 8000 }]);
  });

  it("horários: cada um com o próprio tempo; sem preferência, soma e diz quem fica", async () => {
    expect((await slots(ana))!.times.at(-1)).toBe("11:00");
    expect((await slots(bia))!.times.at(-1)).toBe("10:30");
    const any = (await slots())!;
    expect(any.times.at(-1)).toBe("11:00");
    expect(any.who!["09:00"]).toBe(ana);
    // Ana já tem um atendimento no dia: a vez passa a ser da Bia onde as duas podem
    await book({ professionalId: ana, time: "09:00" });
    const next = (await slots())!;
    expect(next.who!["10:00"]).toBe(bia);
    expect(next.who!["11:00"]).toBe(ana);
  });

  it("agenda com quem foi escolhido, pelo preço e tempo dele", async () => {
    expect(await book({ professionalId: bia })).toMatchObject({ ok: true });
    expect(await appts()).toMatchObject([{ professional_id: bia, price_cents: 12000, long: true }]);
  });

  it("mesmo horário com profissionais diferentes: os dois conseguem; o mesmo, não", async () => {
    const res = await Promise.all([book({ professionalId: ana }), book({ professionalId: bia })]);
    expect(res.every((r) => r.ok)).toBe(true);
    expect(await book({ professionalId: ana })).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect(await book()).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
  });

  it("página aberta antes da publicação (sem profissional): vai para quem está livre", async () => {
    await book({ professionalId: ana });
    expect(await book()).toMatchObject({ ok: true });
    expect((await appts()).map((a) => a.professional_id)).toEqual([ana, bia]);
  });

  it("recusa quem saiu, quem não faz o serviço e quem é de outro estabelecimento", async () => {
    await admin`update professionals set active = false where id = ${bia}`;
    for (const professionalId of [bia, leo, foreign]) {
      expect(await book({ professionalId })).toMatchObject({ ok: false, code: "NOT_FOUND", field: "serviceId" });
      expect(await loadPublicSlots("studio-time", svc, DATE, NOW, professionalId)).toBeNull();
    }
    // Sobrou uma pessoa só: a escolha antiga também não cai na agenda dela
    await admin`update professionals set active = false where id = ${leo}`;
    expect(await book({ professionalId: bia })).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await appts()).toHaveLength(0);
  });

  it("sinal: vale o preço do escolhido; quem aluga e recebe no próprio Pix não usa a conta do estabelecimento", async () => {
    await admin`update tenants set deposit_mode = 'mercadopago', public_pay_full = true where id = ${T}`;
    await admin`insert into payment_accounts (tenant_id,mp_user_id,access_token,live_mode,expires_at) values (${T},'9','x',false,${new Date(NOW.getTime() + 9e9)})`;
    await admin`update services set deposit_required = true where id = ${svc}`;
    await admin`update professionals set payout_method = 'pix', payout_details = 'leo@pix.com' where id = ${leo}`;
    expect(await book({ professionalId: bia, pay: "deposit" })).toMatchObject({ ok: true });
    expect(await appts()).toMatchObject([{ deposit_requested_cents: 6000 }]);
    expect((await loadPublicPage("studio-time", NOW))!.services.find((s) => s.id === own)!.payOptions).toEqual(["local"]);
    expect(await book({ serviceId: own, professionalId: leo, pay: "full" })).toMatchObject({ ok: false, code: "VALIDATION" });
  });
});
