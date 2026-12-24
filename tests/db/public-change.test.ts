// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MessagingTransientError, type MessagingPort } from "@/features/messaging/port";
import type { PushPayload, PushPort } from "@/features/push/port";
import { fakePort } from "../fake-port";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-13T10:00:00-03:00"); // segunda
const DATE = "2030-05-15"; // quarta, 09:00-18:00
const SEEN = { date: DATE, time: "10:00" };
const PHONE = "+5511911112222";

d("link do cliente: remarcar, trocar serviço e pedir cancelamento (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, B: string, pro: string, cli: string;
  let svc: string, longer: string, huge: string, hidden: string, withDeposit: string, notMine: string;
  let change: typeof import("@/features/public-booking/change");
  let createDevice: typeof import("@/features/public-booking/identity").createDevice;
  let withTenant: typeof import("@/db/client").withTenant;

  let sent: { to: string; text: string }[] = [];
  let pushes: PushPayload[] = [];
  let devicesPushed: string[] = [];
  let sendFails: Error | null = null;
  const port = fakePort({
    sendText: async (to: string, text: string) => {
      if (sendFails) throw sendFails;
      sent.push({ to, text });
      return { id: `wa-${Math.random()}` };
    },
  });
  const push: PushPort = {
    send: async (sub, payload) => {
      devicesPushed.push(sub.endpoint.split("/").pop()!);
      pushes.push(payload);
    },
  };
  let portFor: (tenantId: string) => Promise<MessagingPort | null>;
  const deps = () => ({ portFor, push });

  let device: string;
  const who = (over: { device?: string; seen?: { date: string; time: string } } = {}) => ({ device, seen: SEEN, ...over });
  const resched = (time: string, over: Parameters<typeof who>[0] = {}, date = DATE, now = NOW) =>
    change.reschedulePublic("studio-ana", { ...who(over), date, time }, now, deps());
  const swap = (serviceId: string, over: Parameters<typeof who>[0] = {}, now = NOW) =>
    change.swapServicePublic("studio-ana", { ...who(over), serviceId }, now, deps());
  const cancel = (over: Parameters<typeof who>[0] = {}, now = NOW) =>
    change.requestCancelPublic("studio-ana", who(over), now, deps());
  /** Faltam 23 h para o horário visto: fora do prazo de 24 h. */
  const LATE = new Date("2030-05-14T11:00:00-03:00");

  const at = (time: string) => new Date(`${DATE}T${time}:00-03:00`);
  const insert = async (start = "10:00", extra: Record<string, unknown> = {}, client = cli, service = svc) => {
    const row = {
      tenant_id: A,
      client_id: client,
      service_id: service,
      professional_id: pro,
      starts_at: at(start),
      ends_at: new Date(at(start).getTime() + 3600_000),
      price_cents: 12000,
      status: "confirmed",
      ...extra,
    };
    const [r] = await admin`insert into appointments ${admin(row)} returning id`;
    return r.id as string;
  };
  const row = async (id: string) => (await admin`select * from appointments where id = ${id}`)[0];
  const otherClient = async () =>
    (await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Outra','+5511933334444') returning id`)[0].id as string;
  const deviceFor = (tenantId: string) => withTenant(tenantId, (tx) => createDevice(tx, tenantId, PHONE, NOW));
  const allFail = async (code: string, over: Parameters<typeof who>[0] = {}) => {
    for (const res of [
      await resched("14:00", over),
      await swap(longer, over),
      await cancel(over),
      await change.loadChangeSlots("studio-ana", who(over), NOW),
      await change.loadSwapOptions("studio-ana", who(over), NOW),
    ])
      expect(res).toMatchObject({ ok: false, code });
  };

  beforeAll(async () => {
    change = await import("@/features/public-booking/change");
    ({ createDevice } = await import("@/features/public-booking/identity"));
    ({ withTenant } = await import("@/db/client"));
    admin = postgres(url!, { max: 2 });
    await admin`delete from tenants`;
    [{ id: A }] =
      await admin`insert into tenants (name, public_slug, public_booking_on, business_phone) values ('Studio Ana', 'studio-ana', true, '+5511900000000') returning id`;
    [{ id: B }] =
      await admin`insert into tenants (name, public_slug, public_booking_on) values ('Studio Bia', 'studio-bia', true) returning id`;
    [{ id: pro }] = await admin`insert into professionals (tenant_id, display_name) values (${A}, 'Ana') returning id`;
    const [{ id: other }] = await admin`insert into professionals (tenant_id, display_name) values (${A}, 'Rê') returning id`;
    const service = async (name: string, min: number, cents: number, extra: Record<string, unknown> = {}) =>
      (await admin`insert into services ${admin({ tenant_id: A, name, duration_min: min, price_cents: cents, ...extra })} returning id`)[0]
        .id as string;
    svc = await service("Limpeza", 60, 12000);
    longer = await service("Hidratação", 90, 18000, { buffer_min: 15 });
    huge = await service("Dia da noiva", 600, 90000);
    hidden = await service("Escondido", 30, 5000, { public_visible: false });
    withDeposit = await service("Peeling", 60, 20000, { deposit_required: true });
    notMine = await service("Só da Rê", 60, 7000, { assign_all: false });
    await admin`insert into service_professionals (tenant_id, service_id, professional_id) values (${A}, ${notMine}, ${other})`;
    for (const p of [pro, other])
      await admin`insert into working_hours (tenant_id,professional_id,weekday,opens,closes) values (${A},${p},3,'09:00','18:00')`;
    await admin`delete from "user" where id = 'u1'`;
    await admin`insert into "user" (id, name, email) values ('u1', 'Ana', 'ana-link@test.local')`;
    await admin`insert into push_subscriptions (tenant_id,user_id,endpoint,p256dh,auth) values (${A},'u1','https://push.test/1','k','a')`;
  });
  beforeEach(async () => {
    sent = [];
    pushes = [];
    devicesPushed = [];
    sendFails = null;
    portFor = async () => port;
    await admin`delete from appointments`;
    await admin`delete from blocks`;
    await admin`delete from public_booking_attempts`;
    await admin`delete from public_booking_devices`;
    await admin`delete from clients`;
    await admin`update tenants set public_needs_ok = false, reschedule_notice = true, first_reminder = true, reminder_hours = 24 where id = ${A}`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Maria Silva',${PHONE}) returning id`;
    device = await deviceFor(A);
  });
  afterAll(async () => {
    await admin.end();
  });

  it("o histórico registra a remarcação como feita pela cliente, pelo link", async () => {
    const id = await insert("10:00");
    expect(await resched("14:00")).toMatchObject({ ok: true });
    const events = await admin`select kind, author_kind from appointment_events
      where appointment_id = ${id} and kind <> 'created' order by id`;
    expect(events.map((e) => `${e.kind}:${e.author_kind}`)).toContain("moved:client_link");
    expect(events.every((e) => e.author_kind === "client_link")).toBe(true);
  });

  it("dentro do prazo: move, segue confirmado, avisa a cliente e o salão", async () => {
    const id = await insert("10:00", { reminder_sent_at: NOW });
    expect(await resched("14:00")).toEqual({ ok: true, data: { outcome: "moved" } });
    const a = await row(id);
    expect(a.starts_at).toEqual(at("14:00"));
    expect(a.ends_at).toEqual(at("15:00"));
    expect(a).toMatchObject({
      status: "confirmed",
      service_id: svc,
      price_cents: 12000,
      professional_id: pro,
      reminder_sent_at: null,
      reschedule_notice_at: null,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(PHONE);
    expect(pushes).toEqual([
      expect.objectContaining({ title: "Maria remarcou pelo link", url: `/agenda?d=${DATE}`, tag: `link-change-${id}` }),
    ]);
  });

  it("faltando 23 h: vira pedido e o horário continua reservado", async () => {
    const id = await insert("10:00", { cancel_asked_at: NOW });
    expect(await resched("14:00", {}, DATE, LATE)).toEqual({ ok: true, data: { outcome: "requested" } });
    expect(await row(id)).toMatchObject({
      starts_at: at("10:00"),
      status: "reschedule_requested",
      reschedule_pref_date: new Date(`${DATE}T00:00:00Z`),
      reschedule_pref_time: "14:00",
      reschedule_pref_period: null,
      reschedule_pref_at: LATE,
      link_request_at: LATE,
      reply_at: LATE,
      cancel_asked_at: null,
    });
    expect(sent).toHaveLength(0);
    expect(pushes).toEqual([expect.objectContaining({ title: "Maria quer remarcar", url: "/pendencias", tag: `link-change-${id}` })]);
  });

  it("link que espera o ok do salão: sempre pedido", async () => {
    await admin`update tenants set public_needs_ok = true where id = ${A}`;
    const id = await insert();
    expect(await resched("14:00")).toEqual({ ok: true, data: { outcome: "requested" } });
    expect((await row(id)).starts_at).toEqual(at("10:00"));
  });

  it("horário ocupado, fora da janela ou igual ao atual: nada muda", async () => {
    const id = await insert();
    await insert("14:00", {}, await otherClient());
    expect(await resched("14:00")).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect(await resched("14:00", {}, "2030-08-14")).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect(await resched("10:00")).toMatchObject({ ok: false, code: "VALIDATION", field: "time" });
    expect(await resched("14h")).toMatchObject({ ok: false, code: "VALIDATION" });
    const slots = await change.loadChangeSlots("studio-ana", who(), NOW);
    expect(slots.ok).toBe(true);
    const times = slots.ok ? slots.data.find((x) => x.date === DATE)!.times : [];
    // o próprio horário não bloqueia os vizinhos, mas ele mesmo não é opção
    expect(times).toContain("10:30");
    expect(times).not.toContain("10:00");
    expect(times).not.toContain("14:00");
    expect(await row(id)).toMatchObject({ starts_at: at("10:00"), status: "confirmed" });
    expect(sent).toHaveLength(0);
    expect(pushes).toHaveLength(0);
  });

  it("reserva da agenda no lugar sai como horário ocupado", async () => {
    const id = await insert();
    await insert("14:00", { status: "pending_confirmation", deposit_requested_cents: 3000 }, await otherClient());
    expect(await resched("14:00")).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect((await row(id)).starts_at).toEqual(at("10:00"));
  });

  it("a tela mostrava outro horário: nada muda", async () => {
    const id = await insert("11:00");
    await allFail("APPOINTMENT_CLOSED");
    expect(await row(id)).toMatchObject({ starts_at: at("11:00"), status: "confirmed", service_id: svc, link_request_at: null });
  });

  it("aparelho desconhecido ou de outro estabelecimento", async () => {
    await insert();
    await allFail("TICKET_INVALID", { device: "nao-existe" });
    await allFail("TICKET_INVALID", { device: undefined });
    await allFail("TICKET_INVALID", { device: await deviceFor(B) });
  });

  it("sem WhatsApp ou com envio falhando, remarcar vale e a confirmação não reabre", async () => {
    for (const broken of [
      async () => null,
      async () => {
        throw new Error("sem porta");
      },
      async () => {
        sendFails = new MessagingTransientError("rede");
        return port;
      },
    ]) {
      await admin`delete from appointments`;
      await admin`delete from public_booking_attempts`;
      sendFails = null;
      portFor = broken;
      const id = await insert();
      expect(await resched("14:00")).toEqual({ ok: true, data: { outcome: "moved" } });
      expect(await row(id)).toMatchObject({ starts_at: at("14:00"), status: "confirmed", reschedule_notice_at: null });
    }
  });

  it("horário novo já na janela do 1º lembrete: o aviso não pede confirmação e vale como o 1º aviso", async () => {
    await admin`update tenants set reminder_hours = 72 where id = ${A}`;
    const id = await insert();
    expect((await resched("14:00")).ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].text).not.toMatch(/Se precisar remarcar ou cancelar/);
    expect(await row(id)).toMatchObject({ status: "confirmed", reminder_sent_at: NOW });
  });

  it("na janela do 1º lembrete mas sem aviso enviado: o lembrete continua por sair", async () => {
    await admin`update tenants set reminder_hours = 72 where id = ${A}`;
    const offs: (() => Promise<unknown>)[] = [
      async () => (portFor = async () => null),
      async () => (sendFails = new MessagingTransientError("rede")),
      async () => admin`update tenants set reschedule_notice = false where id = ${A}`,
      async () => admin`update clients set opted_out_at = ${NOW} where id = ${cli}`,
    ];
    for (const off of offs) {
      await admin`delete from appointments`;
      await admin`delete from public_booking_attempts`;
      await admin`update tenants set reschedule_notice = true where id = ${A}`;
      portFor = async () => port;
      sendFails = null;
      await off();
      const id = await insert();
      expect((await resched("14:00")).ok).toBe(true);
      expect(await row(id)).toMatchObject({ status: "confirmed", reminder_sent_at: null });
    }
    expect(sent).toHaveLength(0);
  });

  it("o worker que roda entre a gravação e o aviso não reabre a confirmação", async () => {
    const id = await insert();
    const { sendDueRescheduleNotices } = await import("@/features/messaging/reschedule-send");
    let queued: unknown = "não lido";
    portFor = async () => {
      // o que fica gravado se o processo cair aqui
      queued = (await row(id)).reschedule_notice_at;
      await withTenant(A, (tx) => sendDueRescheduleNotices(tx, A, port, new Date(NOW.getTime() + 3600_000)));
      return port;
    };
    expect((await resched("14:00")).ok).toBe(true);
    expect(queued).toBeNull();
    expect(sent).toHaveLength(1);
    expect(await row(id)).toMatchObject({ status: "confirmed", reschedule_notice_at: null });
  });

  it("o salão remarca entre a gravação e o aviso: o horário do salão não sai como confirmado", async () => {
    const id = await insert();
    const { moveAppointment } = await import("@/features/appointments/core");
    const { sendDueRescheduleNotices } = await import("@/features/messaging/reschedule-send");
    portFor = async () => {
      await withTenant(A, (tx) => moveAppointment(tx, A, id, at("16:00"), at("17:00"), "later"));
      return port;
    };
    expect((await resched("14:00")).ok).toBe(true);
    expect(sent).toHaveLength(0);
    const pending = await row(id);
    expect(pending.starts_at).toEqual(at("16:00"));
    expect(pending.reschedule_notice_at).not.toBeNull();
    // o aviso do salão sai pelo caminho dele, reabrindo a confirmação
    const run = await withTenant(A, (tx) => sendDueRescheduleNotices(tx, A, port, new Date(NOW.getTime() + 3600_000)));
    expect(run).toEqual({ sent: 1, failed: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("16:00");
    expect(await row(id)).toMatchObject({ status: "pending_confirmation", reschedule_notice_at: null });
  });

  it("reserva com sinal em aberto: move na hora e continua reserva, com o aviso como o do salão", async () => {
    await admin`update tenants set reminder_hours = 72 where id = ${A}`;
    const id = await insert("10:00", { status: "pending_confirmation", deposit_requested_cents: 3000 });
    expect(await resched("14:00")).toEqual({ ok: true, data: { outcome: "moved" } });
    expect(await row(id)).toMatchObject({
      starts_at: at("14:00"),
      status: "pending_confirmation",
      deposit_requested_cents: 3000,
      reschedule_notice_at: null,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toMatch(/Se precisar remarcar ou cancelar/);
    expect(pushes).toEqual([expect.objectContaining({ title: "Maria remarcou pelo link" })]);
  });

  it("pendente sem sinal pedido: remarcar confirma", async () => {
    const id = await insert("10:00", { status: "pending_confirmation" });
    expect((await resched("14:00")).ok).toBe(true);
    expect((await row(id)).status).toBe("confirmed");
  });

  it("pedido pelo link derruba as opções de horário em aberto", async () => {
    for (const ask of [() => resched("14:00", {}, DATE, LATE), () => cancel()]) {
      await admin`delete from appointments`;
      const id = await insert();
      const slots = [{ startsAt: at("15:00").toISOString(), endsAt: at("16:00").toISOString() }];
      await admin`insert into reschedule_offers (tenant_id, appointment_id, slots) values (${A}, ${id}, ${admin.json(slots)})`;
      expect((await ask()).ok).toBe(true);
      const [offer] = await admin`select status from reschedule_offers where appointment_id = ${id}`;
      expect(offer.status).toBe("replaced");
    }
  });

  it("trocar serviço no mesmo início fora da grade: serviço, valor e fim novos", async () => {
    const id = await insert("09:15", { status: "pending_confirmation" });
    const seen = { date: DATE, time: "09:15" };
    const options = await change.loadSwapOptions("studio-ana", who({ seen }), NOW);
    expect(options.ok && Object.fromEntries(options.data.map((o) => [o.name, o.fits]))).toEqual({ "Dia da noiva": false, Hidratação: true });
    expect(await swap(longer, { seen })).toEqual({ ok: true, data: undefined });
    expect(await row(id)).toMatchObject({
      starts_at: at("09:15"),
      ends_at: at("10:45"),
      service_id: longer,
      price_cents: 18000,
      buffer_min: 15,
      status: "pending_confirmation",
    });
    expect(sent).toHaveLength(0);
    expect(pushes).toEqual([expect.objectContaining({ title: "Maria trocou o serviço pelo link", tag: `link-change-${id}` })]);
  });

  it("troca que não cabe (o intervalo do serviço novo conta)", async () => {
    const id = await insert();
    // 10:00 + 90 min + 15 de intervalo encosta em quem começa 11:30
    await insert("11:30", {}, await otherClient());
    expect(await swap(longer)).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect(await swap(huge)).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect((await row(id)).service_id).toBe(svc);
  });

  it("troca que mexeria em dinheiro ou no combinado vai para o WhatsApp", async () => {
    const id = await insert("10:00", { discount_cents: 100 });
    expect(await swap(longer)).toMatchObject({ ok: false, code: "CHANGE_WHATSAPP" });
    await admin`update appointments set discount_cents = 0, deposit_requested_cents = 3000 where id = ${id}`;
    expect(await swap(longer)).toMatchObject({ ok: false, code: "CHANGE_WHATSAPP" });
    await admin`update appointments set deposit_requested_cents = null where id = ${id}`;
    for (const [i, s] of [svc, hidden].entries())
      await admin`insert into appointment_services (tenant_id,appointment_id,service_id,price_cents,duration_min,position) values (${A},${id},${s},1000,30,${i})`;
    expect(await swap(longer)).toMatchObject({ ok: false, code: "CHANGE_WHATSAPP" });
    expect((await row(id)).service_id).toBe(svc);
  });

  it("serviço que o link não oferece na troca", async () => {
    await insert();
    for (const s of [hidden, withDeposit, notMine, svc])
      expect(await swap(s)).toMatchObject({ ok: false, code: "NOT_FOUND", field: "serviceId" });
  });

  it("pedir cancelamento: vira pedido uma vez só", async () => {
    const id = await insert();
    expect(await cancel()).toEqual({ ok: true, data: undefined });
    expect(await row(id)).toMatchObject({
      starts_at: at("10:00"),
      status: "reschedule_requested",
      cancel_asked_at: NOW,
      link_request_at: NOW,
      reply_at: NOW,
      reschedule_pref_date: null,
      reschedule_pref_at: null,
    });
    expect(pushes).toEqual([expect.objectContaining({ title: "Maria quer cancelar", url: "/pendencias" })]);
    expect(await cancel()).toMatchObject({ ok: false, code: "APPOINTMENT_CLOSED" });
  });

  it("um pedido novo substitui o anterior por inteiro, nos dois sentidos", async () => {
    const id = await insert();
    expect((await resched("14:00", {}, DATE, LATE)).ok).toBe(true);
    expect((await cancel({}, LATE)).ok).toBe(true);
    expect(await row(id)).toMatchObject({
      cancel_asked_at: LATE,
      reschedule_pref_date: null,
      reschedule_pref_time: null,
      reschedule_pref_period: null,
      reschedule_pref_at: null,
    });
    const later = new Date(LATE.getTime() + 60_000);
    expect(await resched("15:00", {}, DATE, later)).toEqual({ ok: true, data: { outcome: "requested" } });
    expect(await row(id)).toMatchObject({
      cancel_asked_at: null,
      reschedule_pref_time: "15:00",
      reschedule_pref_at: later,
      link_request_at: later,
    });
  });

  it("6ª mudança na mesma hora: recusada", async () => {
    const id = await insert();
    for (const t of ["11:00", "12:00", "13:00", "14:00", "15:00"])
      expect((await resched(t, {}, DATE, LATE)).ok).toBe(true);
    expect(await resched("16:00", {}, DATE, LATE)).toMatchObject({ ok: false, code: "LINK_RATE_LIMITED" });
    expect(await cancel({}, LATE)).toMatchObject({ ok: false, code: "LINK_RATE_LIMITED" });
    expect(await row(id)).toMatchObject({ reschedule_pref_time: "15:00", cancel_asked_at: null });
  });

  it("com equipe: o push vai a quem atende e à dona, nunca às outras profissionais", async () => {
    const [{ id: other }] = await admin`select id from professionals where tenant_id = ${A} and display_name = 'Rê'`;
    const team = [
      ["dona", "owner", null],
      ["ana", "professional", pro],
      ["re", "professional", other],
    ] as const;
    for (const [k, role, professional] of team) {
      const user = `link-team-${k}`;
      await admin`delete from "user" where id = ${user}`;
      await admin`insert into "user" (id, name, email) values (${user}, ${k}, ${user + "@test.local"})`;
      await admin`insert into memberships (user_id, tenant_id, role, professional_id) values (${user}, ${A}, ${role}, ${professional})`;
      await admin`insert into push_subscriptions (tenant_id,user_id,endpoint,p256dh,auth) values (${A},${user},${"https://push.test/" + k},'k','a')`;
    }
    try {
      for (const [professional, expected] of [
        [pro, ["ana", "dona"]],
        [other, ["dona", "re"]],
      ] as const) {
        await admin`delete from appointments`;
        await insert("10:00", { professional_id: professional });
        devicesPushed = [];
        expect((await cancel()).ok).toBe(true);
        expect([...devicesPushed].sort()).toEqual(expected);
      }
    } finally {
      await admin`delete from memberships where tenant_id = ${A}`;
      for (const [k] of team) await admin`delete from "user" where id = ${"link-team-" + k}`;
    }
  });

  it("aviso de remarcação do salão na fila: o pedido da cliente não é apagado pelo worker", async () => {
    const { sendDueRescheduleNotices } = await import("@/features/messaging/reschedule-send");
    for (const ask of [() => resched("14:00", {}, DATE, LATE), () => cancel({}, LATE)]) {
      await admin`delete from appointments`;
      // Os avisos gravados são do horário antigo: o zeramento ficava para o envio do aviso do salão
      const old = { reminder_sent_at: NOW, nudge_sent_at: NOW, no_reply_at: NOW };
      const id = await insert("10:00", { reschedule_notice_at: LATE, notified_starts_at: at("09:00"), ...old });
      expect((await ask()).ok).toBe(true);
      await withTenant(A, (tx) => sendDueRescheduleNotices(tx, A, port, new Date(LATE.getTime() + 3600_000)));
      expect(await row(id)).toMatchObject({
        status: "reschedule_requested",
        link_request_at: LATE,
        reschedule_notice_at: null,
        notified_starts_at: at("10:00"),
        reminder_sent_at: null,
        nudge_sent_at: null,
        no_reply_at: null,
      });
      // Sem aviso na fila os avisos são deste horário e ficam
      await admin`delete from appointments`;
      await admin`delete from public_booking_attempts`;
      const same = await insert("10:00", old);
      expect((await ask()).ok).toBe(true);
      expect(await row(same)).toMatchObject({ reminder_sent_at: NOW, nudge_sent_at: NOW, no_reply_at: NOW });
    }
    expect(sent).toHaveLength(0);
  });

  it("esperando o ok do salão ou o pagamento: nenhuma das três", async () => {
    const id = await insert("10:00", { status: "pending_confirmation", awaiting_owner: true });
    await allFail("APPOINTMENT_CLOSED");
    await admin`delete from public_booking_attempts`;
    await admin`update appointments set awaiting_owner = false, public_hold_until = ${new Date(NOW.getTime() - 60_000)} where id = ${id}`;
    await allFail("APPOINTMENT_CLOSED");
    expect(await row(id)).toMatchObject({ starts_at: at("10:00"), service_id: svc, link_request_at: null });
  });
});
