// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/features/team/permissions";
import { fakePort } from "../fake-port";

const h = vi.hoisted(() => ({
  teamDown: false,
  sent: [] as { endpoint: string; title: string }[],
  actor: { tenantId: "", userId: "", role: "owner" as Role, professionalId: null as string | null },
}));
const port = vi.hoisted(() => ({
  send: async (s: { endpoint: string }, p: { title: string }) => void h.sent.push({ endpoint: s.endpoint, title: p.title }),
}));

vi.mock("@/features/push/webpush", () => ({ pushFromEnv: () => port }));
vi.mock("@/features/messaging/evolution", async () => {
  const { fakePort } = await import("../fake-port");
  return { messagingForInstance: () => fakePort({ sendText: async () => ({ id: `w${Math.random()}` }) }) };
});
vi.mock("@/features/google/server", async (orig) => ({
  ...(await orig<typeof import("@/features/google/server")>()),
  syncAppointmentSafe: async () => "ok" as const,
}));
vi.mock("@/features/team/membership", async (orig) => {
  const real = await orig<typeof import("@/features/team/membership")>();
  return {
    ...real,
    membersOf: async (t: string) => {
      if (h.teamDown) throw new Error("equipe fora");
      return real.membersOf(t);
    },
  };
});
vi.mock("@/lib/writable", () => ({ writableOrReadOnly: async () => ({ ok: true, ...h.actor }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/features/reminders/quiet", () => ({
  isQuietHour: () => false,
  nextSendable: (d: Date) => d,
  QUIET_FROM_HOUR: 21,
  QUIET_UNTIL_HOUR: 6,
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-14T12:00:00-03:00"); // terça
const SLOT = new Date("2030-05-16T14:00:00-03:00"); // quinta
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);

d("avisos do cliente vão para a profissional do horário, dona e gerente (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let T: string, S: string, C: string, ana: string, bia: string;
  const sfx = Date.now();
  const u = {
    dona: `ct-dona-${sfx}`,
    gerente: `ct-ger-${sfx}`,
    recep: `ct-rec-${sfx}`,
    ana: `ct-ana-${sfx}`,
    bia: `ct-bia-${sfx}`,
  };
  const digits = "55119" + String(sfx).slice(-8);
  const who = () => h.sent.map((s) => s.endpoint.split("/").pop()!).sort();
  const ANA_TEAM = ["ana", "dona", "gerente"];
  const BIA_TEAM = ["bia", "dona", "gerente"];
  const BOSSES = ["dona", "gerente"];
  const EVERYONE = ["ana", "bia", "dona", "gerente", "recep"];
  let seq = 0;

  let handleInbound: typeof import("@/features/messaging/inbound").handleInbound;
  let notifyBooked: typeof import("@/features/public-booking/book").notifyBooked;
  let releaseExpiredHolds: typeof import("@/features/public-booking/holds").releaseExpiredHolds;
  let listBell: typeof import("@/features/public-booking/bell").listRecentPublicBookings;
  let actions: typeof import("@/features/public-booking/actions");
  let sendOffer: typeof import("@/features/reschedule-offers/send").sendRescheduleOffer;
  let runReminders: typeof import("@/features/reminders/run").runReminders;
  let runWaitlist: typeof import("@/features/waitlist/run").runWaitlist;
  let withTenant: typeof import("@/db/client").withTenant;
  let ownAgendaId: typeof import("@/features/team/permissions").ownAgendaId;

  const wa = () => fakePort({ sendText: async () => ({ id: `o${sfx}-${++seq}` }) });
  const say = (text: string, over: object = {}) =>
    handleInbound(
      { tenantId: T, externalId: `in-${sfx}-${++seq}`, fromMe: false, phoneDigits: digits, text, ...over },
      { portFor: async () => wa(), push: port, now: later(1) },
    );

  const appt = async (prof: string, at = SLOT, extra: Record<string, unknown> = {}) => {
    const [a] = await admin`insert into appointments ${admin({
      tenant_id: T,
      professional_id: prof,
      client_id: C,
      service_id: S,
      starts_at: at,
      ends_at: new Date(at.getTime() + 3_600_000),
      price_cents: 8000,
      status: "confirmed",
      ...extra,
    })} returning id`;
    return a.id as string;
  };
  const publicAppt = (prof: string, extra: Record<string, unknown> = {}, at = SLOT) =>
    appt(prof, at, { booked_via: "public", created_at: NOW, ...extra });
  const awaiting = (prof: string, at = SLOT) =>
    publicAppt(prof, { status: "pending_confirmation", awaiting_owner: true }, at);
  const expiredHold = (prof: string) =>
    publicAppt(prof, {
      status: "pending_confirmation",
      deposit_requested_cents: 3000,
      public_hold_until: later(-30),
    });

  /** Oferta de remarcação enviada para um horário da Bia. */
  const offerForBia = async () => {
    const id = await appt(bia, new Date("2030-05-15T10:00:00-03:00"), {
      status: "reschedule_requested",
      reply_at: NOW,
      reminder_sent_at: later(-60),
    });
    const slots = [{ startsAt: SLOT, endsAt: new Date(SLOT.getTime() + 3_600_000) }];
    await withTenant(T, (tx) => sendOffer(tx, T, id, slots, wa(), NOW));
    h.sent.length = 0;
    return id;
  };

  const entry = async () =>
    (
      await admin`insert into waitlist_entries (tenant_id,client_id,service_ids,weekdays,shifts,expires_at)
        values (${T},${C},${[S]}::uuid[],'{4}','{tarde}','2030-06-10') returning id`
    )[0].id as string;
  /** Oferta da lista de espera aberta (pergunta feita 1 h antes). */
  const waitOffer = async (stage = "offered") => {
    const e = await entry();
    await admin`insert into waitlist_offers (tenant_id,entry_id,slot_start,stage,question_at,question_external_id,service_ids)
      values (${T},${e},${SLOT},${stage},${later(-60)},'q-1',${[S]}::uuid[])`;
  };

  beforeAll(async () => {
    ({ handleInbound } = await import("@/features/messaging/inbound"));
    ({ notifyBooked } = await import("@/features/public-booking/book"));
    ({ releaseExpiredHolds } = await import("@/features/public-booking/holds"));
    ({ listRecentPublicBookings: listBell } = await import("@/features/public-booking/bell"));
    actions = await import("@/features/public-booking/actions");
    ({ sendRescheduleOffer: sendOffer } = await import("@/features/reschedule-offers/send"));
    ({ runReminders } = await import("@/features/reminders/run"));
    ({ runWaitlist } = await import("@/features/waitlist/run"));
    ({ withTenant } = await import("@/db/client"));
    ({ ownAgendaId } = await import("@/features/team/permissions"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    [{ id: T }] =
      await admin`insert into tenants (name, whatsapp_instance) values (${"Salão CT " + sfx}, ${"ct-" + sfx}) returning id`;
    [{ id: S }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Clara Lima',${"+" + digits}) returning id`;
    [{ id: ana }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Ana',0) returning id`;
    [{ id: bia }] =
      await admin`insert into professionals (tenant_id, display_name, position) values (${T},'Bia',1) returning id`;
    await admin`insert into working_hours (tenant_id,weekday,opens,closes) values (${T},4,'14:00','17:00')`;
    const mk = async (k: keyof typeof u, role: Role, prof: string | null) => {
      await admin`insert into "user" (id, name, email, "createdAt") values (${u[k]}, ${k}, ${u[k] + "@x.com"}, now())`;
      await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${u[k]}, ${T}, ${role}, ${prof})`;
      await admin`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth) values (${T}, ${u[k]}, ${"https://push.test/" + k}, 'p', 'a')`;
    };
    await mk("dona", "owner", null);
    await mk("gerente", "admin", null);
    await mk("recep", "reception", null);
    await mk("ana", "professional", ana);
    await mk("bia", "professional", bia);
  });
  afterAll(async () => {
    await admin`delete from tenants where id = ${T}`;
    for (const id of Object.values(u)) await admin`delete from "user" where id = ${id}`;
    await admin.end();
  });
  beforeEach(async () => {
    h.teamDown = false;
    await admin`delete from waitlist_entries where tenant_id = ${T}`;
    await admin`delete from appointments where tenant_id = ${T}`;
    await admin`delete from messages where tenant_id = ${T}`;
    h.sent.length = 0;
  });

  describe("link", () => {
    it("marcado com a Ana: ana, dona e gerente", async () => {
      await notifyBooked(T, await publicAppt(ana), NOW);
      expect(who()).toEqual(ANA_TEAM);
    });

    it("pedido esperando o ok da Ana: ana, dona e gerente", async () => {
      await notifyBooked(T, await awaiting(ana), NOW);
      expect(h.sent[0]?.title).toBe("Agendamento esperando seu ok");
      expect(who()).toEqual(ANA_TEAM);
    });

    it("reserva da Ana vencida: ana, dona e gerente", async () => {
      await expiredHold(ana);
      await releaseExpiredHolds(NOW, port);
      expect(h.sent[0]?.title).toMatch(/não pagou/);
      expect(who()).toEqual(ANA_TEAM);
    });
  });

  describe("oferta de remarcação do horário da Bia", () => {
    it("aceita: bia, dona e gerente", async () => {
      await offerForBia();
      await say("1");
      expect(h.sent[0]?.title).toMatch(/escolheu/);
      expect(who()).toEqual(BIA_TEAM);
    });

    it("horário ocupado: bia, dona e gerente", async () => {
      await offerForBia();
      await appt(bia);
      await say("1");
      expect(h.sent[0]?.title).toMatch(/ocupado/);
      expect(who()).toEqual(BIA_TEAM);
    });

    it("nenhum desses: bia, dona e gerente", async () => {
      await offerForBia();
      await say("2");
      expect(h.sent[0]?.title).toMatch(/nenhum dos horários/);
      expect(who()).toEqual(BIA_TEAM);
    });

    it("vencida sem resposta, pela rodada do worker: bia, dona e gerente", async () => {
      await offerForBia();
      await runReminders(async () => wa(), later(13 * 60), port);
      const expired = h.sent.filter((s) => s.title.includes("não respondeu aos horários"));
      h.sent.splice(0, h.sent.length, ...expired);
      expect(who()).toEqual(BIA_TEAM);
    });
  });

  describe("lista de espera", () => {
    it("aceita (horário da Ana): ana, dona e gerente", async () => {
      await waitOffer();
      await say("1");
      expect(h.sent[0]?.title).toMatch(/aceitou/);
      expect(who()).toEqual(ANA_TEAM);
    });

    it("saiu da lista: dona e gerente", async () => {
      await waitOffer("declined");
      await say("pode me tirar da lista");
      expect(h.sent[0]?.title).toMatch(/saiu da lista/);
      expect(who()).toEqual(BOSSES);
    });

    it("mudou a preferência: dona e gerente", async () => {
      await waitOffer("declined");
      await say("só sábado de manhã");
      expect(h.sent[0]?.title).toMatch(/mudou para/);
      expect(who()).toEqual(BOSSES);
    });

    it("conferir a conversa: dona e gerente", async () => {
      await waitOffer();
      await say("[foto]", { media: true });
      expect(h.sent[0]?.title).toMatch(/confira a conversa/);
      expect(who()).toEqual(BOSSES);
    });

    it("horário já ocupado: dona e gerente", async () => {
      await waitOffer();
      await appt(ana);
      await say("1");
      expect(h.sent[0]?.title).toMatch(/quis/);
      expect(who()).toEqual(BOSSES);
    });

    it("abriu horário: profissional padrão do salão, dona e gerente", async () => {
      await entry();
      await runWaitlist(port, NOW);
      expect(who()).toEqual(ANA_TEAM);
    });
  });

  it("pedido solto de remarcar do horário da Bia: bia, dona e gerente", async () => {
    await appt(bia);
    await say("preciso remarcar");
    expect(who()).toEqual(BIA_TEAM);
  });

  it("pedido solto de cancelar do horário da Bia: bia, dona e gerente", async () => {
    await appt(bia);
    await say("quero cancelar");
    expect(who()).toEqual(BIA_TEAM);
  });

  describe("leitura da equipe falha: todos, como hoje", () => {
    it.each([
      ["link", async () => notifyBooked(T, await publicAppt(ana), NOW)],
      [
        "reserva vencida",
        async () => {
          await expiredHold(ana);
          await releaseExpiredHolds(NOW, port);
        },
      ],
      [
        "oferta de remarcação",
        async () => {
          await offerForBia();
          await say("1");
        },
      ],
      [
        "lista de espera aceita",
        async () => {
          await waitOffer();
          await say("1");
        },
      ],
      [
        "abriu horário",
        async () => {
          await entry();
          await runWaitlist(port, NOW);
        },
      ],
      [
        "pedido solto",
        async () => {
          await appt(bia);
          await say("preciso remarcar");
        },
      ],
    ])("%s", async (_name, run) => {
      h.teamDown = true;
      await run();
      expect(who()).toEqual(EVERYONE);
    });
  });

  const actor = (k: keyof typeof u, role: Role, professionalId: string | null) => ({
    tenantId: T,
    userId: u[k],
    role,
    professionalId,
  });

  it("sino: a Ana só vê agendamento do link da agenda dela; dona, gerente e recepção veem todos", async () => {
    const a = await publicAppt(ana);
    const b = await publicAppt(bia);
    const seen = async (who: ReturnType<typeof actor>) =>
      (await withTenant(T, (tx) => listBell(tx, NOW, 7, ownAgendaId(who)))).map((r) => r.id).sort();
    expect(await seen(actor("ana", "professional", ana))).toEqual([a]);
    for (const boss of [actor("dona", "owner", null), actor("gerente", "admin", null), actor("recep", "reception", null)])
      expect(await seen(boss)).toEqual([a, b].sort());
  });

  it("a Ana aprova e recusa pedido da agenda dela; no da Bia recebe FORBIDDEN e nada muda", async () => {
    h.actor = actor("ana", "professional", ana);
    const row = async (id: string) =>
      (await admin`select status, awaiting_owner from appointments where id = ${id}`)[0];
    const otherDay = new Date("2030-05-23T14:00:00-03:00");

    const hers = await awaiting(ana);
    const theirs = await awaiting(bia);
    const forbidden = { ok: false, code: "FORBIDDEN" };
    expect(await actions.approveInfoAction(theirs)).toBeNull();
    expect(await actions.approvePublicBookingAction(theirs)).toMatchObject(forbidden);
    expect(await actions.refusePublicBookingAction(theirs)).toMatchObject(forbidden);
    expect(await row(theirs)).toEqual({ status: "pending_confirmation", awaiting_owner: true });

    expect(await actions.approveInfoAction(hers)).toMatchObject({ client: "Clara Lima" });
    expect(await actions.approvePublicBookingAction(hers)).toMatchObject({ ok: true });
    expect(await row(hers)).toEqual({ status: "confirmed", awaiting_owner: false });

    const second = await awaiting(ana, otherDay);
    expect(await actions.refusePublicBookingAction(second)).toMatchObject({ ok: true });
    expect((await row(second)).status).toBe("cancelled");
  });
});
