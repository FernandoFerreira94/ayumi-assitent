// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fakePort } from "../fake-port";

const session = vi.hoisted(() => ({ tenantId: "", userId: "" }));
vi.mock("@/lib/tenant", () => {
  const who = async () => ({
    tenantId: session.tenantId,
    userId: session.userId,
    userName: "Gi",
    role: "admin" as const,
    professionalId: null,
  });
  return { requireTenant: who, requireWritableTenant: who };
});
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/features/messaging/evolution", async () => {
  const { fakePort } = await import("../fake-port");
  return { messagingForInstance: () => fakePort({ sendText: async () => ({ id: `ev-${Math.random()}` }) }) };
});
vi.mock("@/features/google/server", async (orig) => ({
  ...(await orig<typeof import("@/features/google/server")>()),
  syncAppointmentSafe: async () => "off" as const,
}));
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
const DATE = "2030-05-16"; // quinta
const at = (time: string, date = DATE) => new Date(`${date}T${time}:00-03:00`);

d("cada caminho diz quem fez (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string, slug: string;
  const tenants: string[] = [];
  const sfx = Date.now();
  const GI = `u-gi-${sfx}`;
  let n = 0;
  let appActions: typeof import("@/features/appointments/actions");
  let publicActions: typeof import("@/features/public-booking/actions");
  let fixedActions: typeof import("@/features/fixed-slots/actions");
  let bookPublic: typeof import("@/features/public-booking/book").bookPublic;
  let hashTicket: typeof import("@/features/public-booking/otp-rules").hashTicket;
  let handleInbound: typeof import("@/features/messaging/inbound").handleInbound;
  let releaseExpiredHolds: typeof import("@/features/public-booking/holds").releaseExpiredHolds;
  let withTenant: typeof import("@/db/client").withTenant;

  /** Um estúdio novo por teste: horários, conversa e histórico não se misturam. */
  const studio = async () => {
    slug = `autores-${sfx}-${++n}`;
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_instance, public_slug, public_booking_on)
      values ('Studio Autores', ${slug}, ${slug}, true) returning id`;
    tenants.push(T);
    session.tenantId = T;
    [{ id: S }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,10000) returning id`;
    [{ id: C }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Souza','+5511977400001') returning id`;
    for (const weekday of [1, 2, 3, 4, 5, 6])
      await admin`insert into working_hours (tenant_id, weekday, opens, closes) values (${T}, ${weekday}, '09:00', '20:00')`;
  };

  const events = () =>
    admin`select appointment_id, kind, author_kind, author_user_id, author_name from appointment_events
      where tenant_id = ${T} order by id`;
  const trail = async (id: string) =>
    (await events()).filter((e) => e.appointment_id === id).map((e) => `${e.kind}:${e.author_kind}`);

  const say = (text: string) =>
    handleInbound({ tenantId: T, externalId: `in-${++n}-${sfx}`, fromMe: false, phoneDigits: "5511977400001", text }, {
      portFor: async () => fakePort({ sendText: async () => ({ id: `out-${++n}-${sfx}` }) }),
      push: null,
      now: NOW,
    } as never);

  /** Horário que já estava marcado (inserido por fora: entra no histórico como "system"). */
  const booked = async (time: string, over: { status?: string; reminder?: Date | null; hold?: Date | null } = {}) => {
    const [a] = await admin`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status,reminder_sent_at,public_hold_until,deposit_requested_cents)
      values (${T},${C},${S},10000,${at(time)},${new Date(at(time).getTime() + 3_600_000)},${over.status ?? "pending_confirmation"},${over.reminder ?? null},${over.hold ?? null},${over.hold ? 3000 : null}) returning id`;
    return a.id as string;
  };

  const linkBooking = async (time: string) => {
    const phone = `+55119876${String(++n).padStart(5, "0")}`;
    const ticket = `tk-${sfx}-${n}`;
    await admin`insert into public_booking_codes (tenant_id, phone_e164, code_hash, expires_at, used_at, ticket_hash, ticket_expires_at)
      values (${T}, ${phone}, 'x', ${new Date(NOW.getTime() + 600_000)}, ${NOW}, ${hashTicket(ticket)}, ${new Date(NOW.getTime() + 900_000)})`;
    const r = await bookPublic(slug, { ticket, serviceId: S, date: DATE, time, name: "Lia" }, NOW, {
      whatsappOpen: async () => true,
      afterBooked: async () => {},
    });
    expect(r).toMatchObject({ ok: true });
    return (await admin`select id from appointments where tenant_id = ${T} and starts_at = ${at(time)}`)[0]!.id as string;
  };

  beforeAll(async () => {
    appActions = await import("@/features/appointments/actions");
    publicActions = await import("@/features/public-booking/actions");
    fixedActions = await import("@/features/fixed-slots/actions");
    ({ bookPublic } = await import("@/features/public-booking/book"));
    ({ hashTicket } = await import("@/features/public-booking/otp-rules"));
    ({ handleInbound } = await import("@/features/messaging/inbound"));
    ({ releaseExpiredHolds } = await import("@/features/public-booking/holds"));
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 2, onnotice: () => {} });
    session.userId = GI;
    await admin`insert into "user" (id, name, email) values (${GI}, 'Gi', ${`${GI}@t.test`})`;
  }, 120_000);
  afterAll(async () => {
    await admin`delete from tenants where id = any(${tenants})`;
    await admin`delete from "user" where id = ${GI}`;
    await admin.end();
  });

  it("a gerente marca, muda e cancela pelo app", async () => {
    await studio();
    const fd = new FormData();
    fd.set("clientId", C);
    fd.append("serviceIds", S);
    fd.set("date", DATE);
    fd.set("time", "10:00");
    const made = await appActions.createAppointment(null, fd);
    if (!made.ok) throw new Error(made.code);
    const id = made.data.id;
    expect(await appActions.rescheduleAppointment(id, DATE, "14:00", 60)).toMatchObject({ ok: true });
    expect(await appActions.updateStatus(id, "cancelled")).toMatchObject({ ok: true });

    expect(await trail(id)).toEqual(["created:staff", "moved:staff", "cancelled:staff"]);
    for (const e of await events()) expect(e).toMatchObject({ author_user_id: GI, author_name: "Gi" });
  });

  it("link do cliente", async () => {
    await studio();
    const id = await linkBooking("10:00");
    expect(await trail(id)).toEqual(["created:client_link"]);
  });

  it("aceite da lista de espera e da oferta de remarcação", async () => {
    await studio();
    const [e] = await admin`insert into waitlist_entries (tenant_id,client_id,service_ids,weekdays,shifts,expires_at)
      values (${T},${C},${[S]}::uuid[],'{4}','{tarde}','2030-06-10') returning id`;
    const asked = new Date(NOW.getTime() - 3_600_000);
    await admin`insert into waitlist_offers (tenant_id,entry_id,slot_start,stage,question_at,question_external_id,service_ids)
      values (${T},${e.id},${at("14:00")},'offered',${asked},'q-1',${[S]}::uuid[])`;
    await admin`insert into messages (tenant_id,client_id,direction,kind,body,external_id,created_at)
      values (${T},${C},'out','waitlist','oferta',${`w-${sfx}`},${asked})`;
    await say("1");
    const [made] = await admin`select id from appointments where tenant_id = ${T}`;
    expect(await trail(made!.id)).toEqual(["created:client_whatsapp"]);

    await studio();
    const id = await booked("10:00", { status: "reschedule_requested", reminder: new Date(NOW.getTime() - 3_600_000) });
    await admin`update appointments set reply_at = ${NOW} where id = ${id}`;
    const { sendRescheduleOffer } = await import("@/features/reschedule-offers/send");
    const slot = { startsAt: at("16:00"), endsAt: at("17:00") };
    const port = fakePort({ sendText: async () => ({ id: `of-${sfx}` }) });
    expect(await withTenant(T, (tx) => sendRescheduleOffer(tx, T, id, [slot], port, NOW))).toBe("sent");
    await say("1");
    const moves = (await events()).filter((x) => x.appointment_id === id && x.kind === "moved");
    expect(moves.map((x) => x.author_kind)).toEqual(["client_whatsapp"]);
  });

  it("cliente confirma o lembrete", async () => {
    await studio();
    const id = await booked("10:00", { reminder: NOW });
    expect(await say("1")).toMatchObject({ intent: "confirm", appointmentId: id });
    expect(await trail(id)).toEqual(["created:system", "confirmed:client_whatsapp"]);
  });

  it("aprovar sem cobrar, aprovar com sinal e recusar", async () => {
    await studio();
    await admin`update tenants set public_needs_ok = true, pix_key = '11987654321', deposit_mode = 'pix_key' where id = ${T}`;
    const free = await linkBooking("09:00");
    const deposit = await linkBooking("11:00");
    const refused = await linkBooking("13:00");
    expect(await publicActions.approvePublicBookingAction(free)).toMatchObject({ ok: true });
    expect(await publicActions.approvePublicBookingAction(deposit, { kind: "deposit", cents: 3000 })).toMatchObject({ ok: true });
    expect(await publicActions.refusePublicBookingAction(refused)).toMatchObject({ ok: true });

    expect(await trail(free)).toEqual(["created:client_link", "approved:staff"]);
    expect(await trail(deposit)).toEqual(["created:client_link", "approved:staff"]);
    expect(await trail(refused)).toEqual(["created:client_link", "refused:staff"]);
  });

  it("duas pessoas decidem ao mesmo tempo: uma vence, a outra recebe NOT_FOUND e há uma linha só", async () => {
    await studio();
    await admin`update tenants set public_needs_ok = true where id = ${T}`;
    for (const time of ["09:00", "11:00", "13:00"]) {
      const id = await linkBooking(time);
      const both = await Promise.all([
        publicActions.approvePublicBookingAction(id),
        publicActions.refusePublicBookingAction(id),
      ]);
      expect(both.filter((r) => r.ok)).toHaveLength(1);
      expect(both.find((r) => !r.ok)).toMatchObject({ code: "NOT_FOUND" });
      expect(await trail(id)).toEqual(["created:client_link", both[0]!.ok ? "approved:staff" : "refused:staff"]);
    }
    // Duas recusas juntas: a segunda não acha mais o pedido
    const id = await linkBooking("15:00");
    const both = await Promise.all([publicActions.refusePublicBookingAction(id), publicActions.refusePublicBookingAction(id)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(await trail(id)).toEqual(["created:client_link", "refused:staff"]);
  });

  it("reserva do link vencida sem pagar", async () => {
    await studio();
    const id = await booked("10:00", { hold: new Date(NOW.getTime() - 3_600_000) });
    await releaseExpiredHolds(NOW, null);
    expect(await trail(id)).toEqual(["created:system", "cancelled:system"]);
  });

  it("aceitar comprovante registra quem aceitou; pedido do link vira aprovado, não confirmado", async () => {
    const { acceptProofAction } = await import("@/features/deposit-proofs/actions");
    // Com WhatsApp quem confirma é o envio do recibo; sem WhatsApp, o próprio registro do pagamento
    for (const whatsapp of [true, false])
      for (const awaiting of [false, true]) {
        await studio();
        if (!whatsapp) await admin`update tenants set whatsapp_instance = null where id = ${T}`;
        const id = await booked("10:00");
        await admin`update appointments set deposit_requested_cents = 3000, awaiting_owner = ${awaiting},
          booked_via = ${awaiting ? "public" : null} where id = ${id}`;
        const [proof] = await admin`insert into deposit_proofs (tenant_id, client_id, appointment_id, mime, image, status, reason)
          values (${T}, ${C}, ${id}, 'image/png', ${Buffer.from("89504e47", "hex")}, 'unreadable', 'ai_failed') returning id`;
        expect(await acceptProofAction(proof!.id)).toMatchObject({ ok: true });

        expect(await trail(id)).toEqual(["created:system", awaiting ? "approved:staff" : "confirmed:staff"]);
        expect((await events()).at(-1)).toMatchObject({ author_user_id: GI, author_name: "Gi" });
        const [a] = await admin`select status, awaiting_owner from appointments where id = ${id}`;
        expect(a).toMatchObject({ status: "confirmed", awaiting_owner: false });
      }
  });

  it("desativar profissional: cancelar ou passar os horários registra quem desativou", async () => {
    const { removeProfessional } = await import("@/features/team/actions");
    for (const kind of ["cancel", "reassign"] as const) {
      await studio();
      const [ana] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Ana',5) returning id`;
      const [bia] = await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',6) returning id`;
      const id = await booked("10:00");
      await admin`update appointments set professional_id = ${ana!.id} where id = ${id}`;
      const before = (await trail(id)).length;
      const plan = kind === "cancel" ? { kind } : { kind, toProfessionalId: bia!.id as string };
      expect(await removeProfessional(ana!.id, plan)).toMatchObject({ ok: true });

      expect((await trail(id)).slice(before)).toEqual([kind === "cancel" ? "cancelled:staff" : "professional_changed:staff"]);
      expect((await events()).at(-1)).toMatchObject({ author_user_id: GI, author_name: "Gi" });
    }
  });

  it("horário fixo criado na folha", async () => {
    await studio();
    const pk = await import("@/features/wallet/packages");
    const packageId = await withTenant(T, async (tx) => {
      const templateId = (await pk.createTemplate(tx, T, {
        kind: "sessions",
        name: "Pacote 4",
        serviceIds: [S],
        sessionsPaid: null,
        sessionsTotal: 4,
        priceCents: 32000,
        startsOn: null,
        endsOn: null,
        maxClients: null,
      }))!;
      const r = await pk.sellPackage(tx, { tenantId: T, clientId: C, templateId, method: "pix", today: "2031-12-14" });
      if (!r.ok) throw new Error(r.reason);
      return r.clientPackageId;
    });
    const r = await fixedActions.createFixedSlotAction({
      clientId: C,
      clientPackageId: packageId,
      serviceIds: [S],
      rule: { weekday: 5, time: "18:00", everyWeeks: 1, startsOn: "2031-12-14" },
    });
    if (!r.ok) throw new Error(r.code);
    expect((await events()).map((e) => `${e.kind}:${e.author_kind}:${e.author_name}`)).toEqual(
      Array(4).fill("created:staff:Gi"),
    );
  });
});
