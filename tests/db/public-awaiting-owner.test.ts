// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fakePort } from "../fake-port";

const h = vi.hoisted(() => ({
  tenantId: "",
  texts: [] as string[],
  pushes: [] as { title: string }[],
  synced: [] as string[],
}));
vi.mock("@/features/messaging/evolution", () => {
  const sendText = async (_to: string, text: string) => {
    h.texts.push(text);
    return { id: `m${h.texts.length}` };
  };
  // Aviso com modelo sai como o texto pronto, igual à Evolution
  return { messagingForInstance: () => ({ sendText, sendNotice: (to: string, n: { text: string }) => sendText(to, n.text) }) };
});
vi.mock("@/features/push/webpush", () => ({ pushFromEnv: () => ({ send: async () => {} }) }));
vi.mock("@/features/push/core", () => ({
  sendToAll: async (_tx: unknown, _port: unknown, payload: { title: string }) => {
    h.pushes.push(payload);
    return { sent: 1, removed: 0, failed: 0 };
  },
}));
vi.mock("@/features/google/server", () => ({
  syncAppointmentSafe: async (_t: string, id: string) => {
    h.synced.push(id);
    return "synced";
  },
}));
vi.mock("@/lib/writable", () => ({ writableOrReadOnly: async () => ({ ok: true, tenantId: h.tenantId, userId: null, role: "owner" as const, professionalId: null }) }));
vi.mock("@/lib/tenant", () => ({ requireWritableTenant: async () => ({ tenantId: h.tenantId, userId: null, role: "owner" as const, professionalId: null }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
// Fora do horário de silêncio em qualquer hora do relógio
vi.mock("@/features/reminders/quiet", () => ({
  isQuietHour: () => false,
  nextSendable: (d: Date) => d,
  QUIET_FROM_HOUR: 21,
  QUIET_UNTIL_HOUR: 6,
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-13T12:00:00-03:00"); // segunda
const DATE = "2030-05-14"; // terça 09:00-12:00

d("agendamento online: Espera meu ok (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, svc: string, cli: string;
  let bookPublic: typeof import("@/features/public-booking/book").bookPublic;
  let notifyBooked: typeof import("@/features/public-booking/book").notifyBooked;
  let hashTicket: typeof import("@/features/public-booking/otp-rules").hashTicket;
  let approveAction: typeof import("@/features/public-booking/actions").approvePublicBookingAction;
  let refuseAction: typeof import("@/features/public-booking/actions").refusePublicBookingAction;
  let infoAction: typeof import("@/features/public-booking/actions").approveInfoAction;
  let loadPublicSlots: typeof import("@/features/public-booking/public").loadPublicSlots;
  let n = 0;

  const ticketFor = async () => {
    const ticket = `tk-${++n}`;
    await admin`insert into public_booking_codes (tenant_id, phone_e164, code_hash, expires_at, used_at, ticket_hash, ticket_expires_at)
      values (${A}, '+5511987654321', 'x', ${new Date(NOW.getTime() + 600_000)}, ${NOW}, ${hashTicket(ticket)}, ${new Date(NOW.getTime() + 900_000)})`;
    return ticket;
  };
  const book = async (time = "09:00") =>
    bookPublic("studio-ana", { ticket: await ticketFor(), serviceId: svc, date: DATE, time, name: "Ana" }, NOW, {
      whatsappOpen: async () => true,
      afterBooked: notifyBooked,
    });
  const bookNeedsOk = async (time = "09:00") => {
    expect(await book(time)).toEqual({ ok: true, data: { status: "pending_confirmation", payUrl: null, pix: null } });
    return (await admin`select id from appointments order by created_at desc limit 1`)[0].id as string;
  };
  const timesOn = async (date: string) =>
    ((await loadPublicSlots("studio-ana", svc, date, NOW))!.find((x) => x.date === date)?.times ?? []);
  const row = async (id: string) =>
    (await admin`select status, awaiting_owner, cancel_notice_at from appointments where id = ${id}`)[0];

  beforeAll(async () => {
    ({ bookPublic, notifyBooked } = await import("@/features/public-booking/book"));
    ({ hashTicket } = await import("@/features/public-booking/otp-rules"));
    ({
      approvePublicBookingAction: approveAction,
      refusePublicBookingAction: refuseAction,
      approveInfoAction: infoAction,
    } = await import(
      "@/features/public-booking/actions"
    ));
    ({ loadPublicSlots } = await import("@/features/public-booking/public"));
    admin = postgres(url!, { max: 2 });
    await admin`delete from tenants`;
    [{ id: A }] =
      await admin`insert into tenants (name, whatsapp_instance, public_slug, public_booking_on, public_needs_ok) values ('Studio Ana', 'inst-a', 'studio-ana', true, true) returning id`;
    h.tenantId = A;
    [{ id: svc }] = await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Limpeza',60,12000) returning id`;
    await admin`insert into working_hours (tenant_id,weekday,opens,closes) values (${A},2,'09:00','12:00')`;
    [{ id: cli }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Bia Souza','+5511987655555') returning id`;
  });
  beforeEach(async () => {
    h.texts.length = 0;
    h.pushes.length = 0;
    h.synced.length = 0;
    await admin`delete from client_ledger`;
    await admin`delete from appointments`;
    await admin`delete from public_booking_codes`;
    await admin`update tenants set pix_key = '11987654321', deposit_mode = 'pix_key', deposit_pct = 30 where id = ${A}`;
    await admin`update clients set opted_out_at = null where tenant_id = ${A}`;
  });
  afterAll(async () => admin.end());

  it("pedido da IA: aparece no sino, aprovar confirma e avisa; recusar libera o horário e avisa", async () => {
    const { listRecentPublicBookings } = await import("@/features/public-booking/bell");
    const { publicBookingAvisos } = await import("@/features/notifications/core");
    const { withTenant } = await import("@/db/client");
    const first = await bookNeedsOk();
    const second = await bookNeedsOk("10:00");
    await admin`update appointments set booked_via = 'ai'`;
    const avisos = publicBookingAvisos(await withTenant(A, (tx) => listRecentPublicBookings(tx, NOW, 7)));
    expect(avisos).toHaveLength(2);
    expect(avisos[0]!.title).toContain("Pedido pela IA");
    expect(avisos[0]!.approval).toBeTruthy();
    expect(await infoAction(first)).not.toBeNull();
    h.texts.length = 0;
    expect(await approveAction(first)).toEqual({ ok: true, data: { messaged: true } });
    expect(await row(first)).toMatchObject({ status: "confirmed", awaiting_owner: false });
    expect(h.texts).toHaveLength(1);
    expect(await refuseAction(second)).toMatchObject({ ok: true });
    expect(await row(second)).toMatchObject({ status: "cancelled" });
    expect((await row(second)).cancel_notice_at).not.toBeNull();
    expect(await timesOn(DATE)).toContain("10:00");
  });

  it("agendar com 'espera meu ok': fica aguardando, sem mensagem à cliente; a dona recebe o push e o Google é avisado", async () => {
    const id = await bookNeedsOk();
    expect(await row(id)).toMatchObject({ status: "pending_confirmation", awaiting_owner: true });
    expect(h.texts).toHaveLength(0);
    expect(h.pushes.map((p) => p.title)).toEqual(["Agendamento esperando seu ok"]);
    expect(h.synced).toEqual([id]);
  });

  it("Aprovar: confirma, manda a confirmação uma vez só, zera a marca e atualiza o Google", async () => {
    const id = await bookNeedsOk();
    h.synced.length = 0;
    expect(await approveAction(id)).toEqual({ ok: true, data: { messaged: true } });
    expect(await row(id)).toMatchObject({ status: "confirmed", awaiting_owner: false });
    expect(h.texts).toHaveLength(1);
    expect(h.synced).toEqual([id]);
    // tocar de novo não confirma nem manda de novo
    expect(await approveAction(id)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(h.texts).toHaveLength(1);
  });

  const depositRow = async (id: string) =>
    (await admin`select status, awaiting_owner, deposit_requested_cents from appointments where id = ${id}`)[0];

  it("aprovar com sinal deixa pending e deposit_requested", async () => {
    const id = await bookNeedsOk();
    expect(await approveAction(id, { kind: "deposit", cents: 3000 })).toMatchObject({ ok: true });
    expect(await depositRow(id)).toMatchObject({ status: "pending_confirmation", awaiting_owner: false, deposit_requested_cents: 3000 });
    // a mensagem leva a chave Pix (modo pix_key)
    expect(h.texts.join("\n")).toContain("11987654321");
  });

  it("aprovar com full usa o preço", async () => {
    const id = await bookNeedsOk();
    expect(await approveAction(id, { kind: "full" })).toMatchObject({ ok: true });
    expect(await depositRow(id)).toMatchObject({ status: "pending_confirmation", awaiting_owner: false, deposit_requested_cents: 12000 });
  });

  it("sinal 0 ou maior que o preço, ou fração, é VALIDATION e o pedido continua esperando", async () => {
    const id = await bookNeedsOk();
    for (const cents of [0, -5, 12001, 10.5]) {
      expect(await approveAction(id, { kind: "deposit", cents })).toMatchObject({ ok: false, code: "VALIDATION" });
    }
    expect(await depositRow(id)).toMatchObject({ status: "pending_confirmation", awaiting_owner: true, deposit_requested_cents: null });
  });

  it("cobrar sem chave Pix nem Mercado Pago é recusado e nada muda", async () => {
    const id = await bookNeedsOk();
    await admin`update tenants set pix_key = null, deposit_mode = 'pix_key' where id = ${A}`;
    expect(await approveAction(id, { kind: "full" })).toMatchObject({ ok: false, code: "PAY_NO_WAY" });
    expect(await depositRow(id)).toMatchObject({ awaiting_owner: true, deposit_requested_cents: null });
    // Mercado Pago escolhido sem conta ativa (ou desligado no servidor) também não tem como receber
    await admin`update tenants set deposit_mode = 'mercadopago' where id = ${A}`;
    expect(await approveAction(id, { kind: "deposit", cents: 3000 })).toMatchObject({ ok: false, code: "PAY_NO_WAY" });
    await admin`update tenants set deposit_mode = 'pix_key' where id = ${A}`;
    // sem cobrança a aprovação segue valendo
    expect(await approveAction(id)).toMatchObject({ ok: true });
    await admin`update tenants set pix_key = '11987654321', deposit_mode = 'pix_key' where id = ${A}`;
  });

  it("approveInfoAction: dados do pedido e sinal sugerido", async () => {
    const id = await bookNeedsOk();
    await admin`update tenants set deposit_pct = 25, deposit_mode = 'pix_key', pix_key = '11987654321' where id = ${A}`;
    expect(await infoAction(id)).toMatchObject({
      client: "Ana",
      service: "Limpeza",
      priceCents: 12000,
      suggestedDepositCents: 3000,
    });
    await admin`update tenants set pix_key = '11987654321', deposit_pct = 30 where id = ${A}`;
    expect(await approveAction(id)).toMatchObject({ ok: true });
    expect(await infoAction(id)).toBeNull(); // já decidido
  });

  it("Aprovar respeita SAIR: aprova, mas a cliente não recebe mensagem", async () => {
    const id = await bookNeedsOk();
    await admin`update clients set opted_out_at = now() where tenant_id = ${A}`;
    expect(await approveAction(id)).toEqual({ ok: true, data: { messaged: false } });
    expect(await row(id)).toMatchObject({ status: "confirmed", awaiting_owner: false });
    expect(h.texts).toHaveLength(0);
  });

  it("Recusar: cancela, libera o horário, agenda o aviso de cancelamento e atualiza o Google", async () => {
    const id = await bookNeedsOk();
    expect(await timesOn(DATE)).not.toContain("09:00");
    h.synced.length = 0;
    expect(await refuseAction(id)).toEqual({ ok: true, data: undefined });
    const r = await row(id);
    expect(r).toMatchObject({ status: "cancelled", awaiting_owner: false });
    expect(r.cancel_notice_at).not.toBeNull();
    expect(await timesOn(DATE)).toContain("09:00");
    expect(h.synced).toEqual([id]);
    expect(await refuseAction(id)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    // nada saiu na hora: o aviso de cancelamento só sai depois da janela do Desfazer
    expect(h.texts).toHaveLength(0);
  });

  it("agendamento comum (sem ok) segue direto: confirmado, com mensagem e sem marca", async () => {
    await admin`update tenants set public_needs_ok = false where id = ${A}`;
    const r = await book();
    await admin`update tenants set public_needs_ok = true where id = ${A}`;
    expect(r).toEqual({ ok: true, data: { status: "confirmed", payUrl: null, pix: null } });
    const [a] = await admin`select awaiting_owner from appointments`;
    expect(a.awaiting_owner).toBe(false);
    expect(h.texts).toHaveLength(1);
  });

  it("a dona decidir pela agenda (setStatus) conta como decisão: a marca sai e o aviso some do sino", async () => {
    const { setStatus } = await import("@/features/appointments/core");
    const { listRecentPublicBookings } = await import("@/features/public-booking/bell");
    const { withTenant } = await import("@/db/client");
    const bell = () => withTenant(A, (tx) => listRecentPublicBookings(tx, NOW, 7));
    const confirmed = await bookNeedsOk("09:00");
    expect((await bell()).map((r) => r.awaitingOwner)).toEqual([true]);
    expect((await withTenant(A, (tx) => setStatus(tx, confirmed, "confirmed", NOW, null))).ok).toBe(true);
    expect(await row(confirmed)).toMatchObject({ status: "confirmed", awaiting_owner: false });
    // sai da lista de "esperando ok" (o relógio do teste é de 2030; created_at nasce com o relógio real)
    expect((await bell()).filter((r) => r.awaitingOwner)).toEqual([]);
    const cancelled = await bookNeedsOk("10:00");
    expect((await withTenant(A, (tx) => setStatus(tx, cancelled, "cancelled", NOW, null))).ok).toBe(true);
    expect(await row(cancelled)).toMatchObject({ status: "cancelled", awaiting_owner: false });
    // Aprovar/Recusar no sino depois disso: já decidido
    expect(await approveAction(cancelled)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  it("conclusão automática ignora pedido do link que a dona nunca aprovou", async () => {
    const { autoConcludePast } = await import("@/features/appointments/core");
    const { withTenant } = await import("@/db/client");
    const id = await bookNeedsOk("09:00");
    const after = new Date("2030-05-14T16:00:00-03:00"); // depois do fim (10:00), dentro dos 7 dias
    expect(await withTenant(A, (tx) => autoConcludePast(tx, after))).toBe(0);
    expect((await row(id)).status).toBe("pending_confirmation");
    await admin`update appointments set awaiting_owner = false where id = ${id}`;
    expect(await withTenant(A, (tx) => autoConcludePast(tx, after))).toBe(1);
  });

  it("Aprovar e Recusar ao mesmo tempo (dois aparelhos): só uma decisão vence", async () => {
    for (let i = 0; i < 4; i++) {
      await admin`delete from client_ledger`;
      await admin`delete from appointments`;
      const id = await bookNeedsOk("09:00");
      const [ap, re] = await Promise.all([approveAction(id), refuseAction(id)]);
      expect([ap.ok, re.ok].filter(Boolean)).toHaveLength(1);
      const r = await row(id);
      expect(r.awaiting_owner).toBe(false);
      expect(r.status).toBe(ap.ok ? "confirmed" : "cancelled");
    }
  });

  it("loadSlotsAction: serviço sumido com o link de pé volta NOT_FOUND com serviceId; link fora do ar, sem campo", async () => {
    const { loadSlotsAction } = await import("@/app/s/[slug]/actions");
    const hidden = (await admin`insert into services (tenant_id,name,duration_min,price_cents,public_visible) values (${A},'Escondido',30,5000,false) returning id`)[0].id;
    expect(await loadSlotsAction("studio-ana", hidden)).toMatchObject({ ok: false, code: "NOT_FOUND", field: "serviceId" });
    await admin`update tenants set public_booking_on = false where id = ${A}`;
    const off = await loadSlotsAction("studio-ana", svc);
    await admin`update tenants set public_booking_on = true where id = ${A}`;
    expect(off).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect((off as { field?: string }).field).toBeUndefined();
    await admin`delete from services where id = ${hidden}`;
  });

  describe("rotinas automáticas ignoram quem espera o ok", () => {
    const add = async (starts: string, over: { awaiting: boolean; reminder?: string | null; nudge?: string | null }) =>
      (
        await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,booked_via,awaiting_owner,reminder_sent_at,nudge_sent_at)
          values (${A},${cli},${svc},${starts},${new Date(Date.parse(starts) + 3600_000).toISOString()},12000,'pending_confirmation','public',${over.awaiting},${over.reminder ?? null},${over.nudge ?? null}) returning id`
      )[0].id as string;
    const port = async () =>
      fakePort({
        sendText: async (_to: string, t: string) => {
          h.texts.push(t);
          return { id: `r${h.texts.length}` };
        },
      });

    it("lembrete (1º aviso): só sai depois do Aprovar", async () => {
      const { runReminders } = await import("@/features/reminders/run");
      const now = new Date("2030-05-13T15:00:00Z");
      const id = await add("2030-05-14T13:00:00Z", { awaiting: true });
      await runReminders(port, now);
      expect(h.texts).toHaveLength(0);
      expect((await admin`select reminder_sent_at from appointments where id = ${id}`)[0].reminder_sent_at).toBeNull();
      await admin`update appointments set awaiting_owner = false where id = ${id}`;
      await runReminders(port, now);
      expect(h.texts).toHaveLength(1);
    });

    it("reforço (2º aviso): não sai", async () => {
      const { runReminders } = await import("@/features/reminders/run");
      const id = await add("2030-05-14T18:00:00Z", { awaiting: true, reminder: "2030-05-13T18:00:00Z" });
      await runReminders(port, new Date("2030-05-14T15:30:00Z"));
      expect(h.texts).toHaveLength(0);
      expect((await admin`select nudge_sent_at from appointments where id = ${id}`)[0].nudge_sent_at).toBeNull();
    });

    it("'sem resposta': não marca nem lista", async () => {
      const { claimNoReplies, listNoReplies } = await import("@/features/reminders/no-reply");
      const { withTenant } = await import("@/db/client");
      const now = new Date("2030-05-14T12:30:00Z");
      const id = await add("2030-05-14T13:00:00Z", { awaiting: true, reminder: "2030-05-13T18:00:00Z" });
      expect(await withTenant(A, (tx) => claimNoReplies(tx, now, null))).toEqual([]);
      await admin`update appointments set no_reply_at = ${now.toISOString()} where id = ${id}`;
      expect(await withTenant(A, (tx) => listNoReplies(tx, new Date("2030-05-14T12:31:00Z")))).toEqual([]);
      await admin`update appointments set awaiting_owner = false where id = ${id}`;
      expect(await withTenant(A, (tx) => listNoReplies(tx, new Date("2030-05-14T12:31:00Z")))).toHaveLength(1);
    });

    it("resposta '1' da cliente não confirma agendamento que espera o ok", async () => {
      const { handleInbound } = await import("@/features/messaging/inbound");
      const now = new Date("2030-05-13T15:00:00Z");
      // estado forçado: já com lembrete gravado, para provar a trava do inbound e não só a falta de lembrete
      const id = await add("2030-05-14T13:00:00Z", { awaiting: true, reminder: now.toISOString() });
      const deps = { portFor: port, push: null, now };
      const msg = { tenantId: A, externalId: "in-1", fromMe: false, phoneDigits: "5511987655555", text: "1" };
      await handleInbound(msg, deps);
      expect(await row(id)).toMatchObject({ status: "pending_confirmation", awaiting_owner: true });
      expect((await admin`select reply_at from appointments where id = ${id}`)[0].reply_at).toBeNull();
      // depois do Aprovar o mesmo "1" vale
      await admin`update appointments set awaiting_owner = false where id = ${id}`;
      await handleInbound({ ...msg, externalId: "in-2" }, deps);
      expect((await row(id)).status).toBe("confirmed");
    });
  });
});
