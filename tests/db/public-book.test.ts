// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-13T12:00:00-03:00"); // segunda
const DATE = "2030-05-14"; // terça: 09:00-12:00, pausa 10:30-11:00 (serviço de 60 min)
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);

d("agendamento online: confirmar e entrar na lista (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let A: string, svc: string, svcHidden: string, svcDeposit: string;
  let bookPublic: typeof import("@/features/public-booking/book").bookPublic;
  let joinWaitlistPublic: typeof import("@/features/public-booking/book").joinWaitlistPublic;
  let hashTicket: typeof import("@/features/public-booking/otp-rules").hashTicket;
  let waOpen = true;
  const booked: string[] = [];
  const deps = {
    whatsappOpen: async () => waOpen,
    afterBooked: async (_t: string, id: string) => {
      booked.push(id);
    },
  };
  let n = 0;
  /** Ticket já verificado para o telefone (o que `verifyCode` deixaria no banco). */
  async function ticketFor(phone: string, opts: { expiresAt?: Date } = {}) {
    const ticket = `tk-${++n}-${Math.random().toString(36).slice(2)}`;
    await admin`insert into public_booking_codes (tenant_id, phone_e164, code_hash, expires_at, used_at, ticket_hash, ticket_expires_at)
      values (${A}, ${phone}, 'x', ${later(10)}, ${NOW}, ${hashTicket(ticket)}, ${opts.expiresAt ?? later(15)})`;
    return ticket;
  }
  const ticketUsed = async (ticket: string) =>
    (await admin`select ticket_used_at from public_booking_codes where ticket_hash = ${hashTicket(ticket)}`)[0].ticket_used_at !== null;
  const count = async () => Number((await admin`select count(*)::int as c from appointments`)[0].c);
  const clientCount = async () => Number((await admin`select count(*)::int as c from clients`)[0].c);
  const book = (ticket: string, over: Record<string, unknown> = {}) =>
    bookPublic("studio-ana", { ticket, serviceId: svc, date: DATE, time: "09:00", name: "Ana Nova", ...over }, NOW, deps);

  beforeAll(async () => {
    ({ bookPublic, joinWaitlistPublic } = await import("@/features/public-booking/book"));
    ({ hashTicket } = await import("@/features/public-booking/otp-rules"));
    admin = postgres(url!, { max: 4 });
    await admin`delete from tenants`;
    [{ id: A }] =
      await admin`insert into tenants (name, whatsapp_instance, public_slug, public_booking_on) values ('Studio Ana', 'inst-a', 'studio-ana', true) returning id`;
    [{ id: svc }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Limpeza de pele',60,12000) returning id`;
    [{ id: svcHidden }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents,public_visible) values (${A},'Escondido',30,5000,false) returning id`;
    [{ id: svcDeposit }] =
      await admin`insert into services (tenant_id,name,duration_min,price_cents,deposit_required) values (${A},'Peeling',90,20000,true) returning id`;
    await admin`insert into working_hours (tenant_id,weekday,opens,closes,break_start,break_end) values (${A},2,'09:00','12:00','10:30','11:00')`;
  });
  beforeEach(async () => {
    waOpen = true;
    booked.length = 0;
    await admin`delete from waitlist_entries`;
    await admin`delete from appointments`;
    await admin`delete from public_booking_codes`;
    await admin`delete from clients`;
    await admin`update tenants set public_needs_ok = false, public_booking_on = true where id = ${A}`;
  });
  afterAll(async () => {
    await admin.end();
  });

  it("agendar pelo link registra o consentimento do WhatsApp, sem mudar a data já gravada", async () => {
    const optin = async (phone: string) => (await admin`select wa_optin_at from clients where phone_e164 = ${phone}`)[0].wa_optin_at;
    await book(await ticketFor("+5511911110070"), { time: "09:00" });
    const first = await optin("+5511911110070");
    expect(first).not.toBeNull();
    await book(await ticketFor("+5511911110070"), { time: "14:00" });
    expect(await optin("+5511911110070")).toEqual(first);
  });

  it("corrida: dois pedidos juntos para o mesmo horário, um ganha e o outro recebe SLOT_TAKEN", async () => {
    const [t1, t2] = [await ticketFor("+5511911110001"), await ticketFor("+5511911110002")];
    const res = await Promise.all([book(t1, { time: "09:00" }), book(t2, { time: "09:00", name: "Bia Nova" })]);
    expect(res.filter((r) => r.ok)).toHaveLength(1);
    expect(res.filter((r) => !r.ok)).toEqual([expect.objectContaining({ ok: false, code: "SLOT_TAKEN" })]);
    expect(await count()).toBe(1);
    // quem perdeu volta atrás por inteiro: ticket e cadastro intactos para escolher outro horário
    const loserTicket = res[0].ok ? t2 : t1;
    expect(await ticketUsed(loserTicket)).toBe(false);
    expect(await clientCount()).toBe(1);
    expect((await book(loserTicket, { time: "09:00" })).ok).toBe(false);
    expect(await book(loserTicket, { time: "11:00" })).toEqual({ ok: true, data: { status: "confirmed", payUrl: null, pix: null } });
    expect(await count()).toBe(2);
  });

  it("trava final: horário tomado depois da conferência (fora da vista de loadFreeSlots) vira SLOT_TAKEN pela exclusão do banco", async () => {
    const t = await ticketFor("+5511911110020");
    const [other] = await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Outra','+5511911119999') returning id`;
    const res = await bookPublic("studio-ana", { ticket: t, serviceId: svc, date: DATE, time: "09:00", name: "Ana Nova" }, NOW, {
      ...deps,
      // outra conexão grava e confirma o mesmo horário depois que a conferência já passou
      afterSlotCheck: async () => {
        await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
          values (${A}, ${other.id}, ${svc}, ${`${DATE} 09:00-03`}, ${`${DATE} 10:00-03`}, 12000, 'confirmed')`;
      },
    });
    expect(res).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect(await count()).toBe(1);
    expect(await ticketUsed(t)).toBe(false);
    expect(await clientCount()).toBe(1);
    expect(booked).toHaveLength(0);
  });

  it("sino: agendamento do link aparece, o feito no app não (e some depois de passar ou cancelar)", async () => {
    const { listRecentPublicBookings } = await import("@/features/public-booking/bell");
    const { publicBookingAvisos } = await import("@/features/notifications/core");
    const { withTenant } = await import("@/db/client");
    expect((await book(await ticketFor("+5511911110021"), { name: "Fabi Souza" })).ok).toBe(true);
    const [app] = await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Pelo App','+5511911118888') returning id`;
    await admin`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status)
      values (${A}, ${app.id}, ${svc}, ${`${DATE} 11:00-03`}, ${`${DATE} 12:00-03`}, 12000, 'confirmed')`;
    // o relógio do teste é de 2030; created_at nasce com o relógio real
    await admin`update appointments set created_at = ${NOW}`;
    const list = () => withTenant(A, (tx) => listRecentPublicBookings(tx, NOW, 7));
    const rows = await list();
    expect(rows.map((r) => r.clientName)).toEqual(["Fabi Souza"]);
    const [aviso] = publicBookingAvisos(rows);
    expect(aviso).toMatchObject({ tone: "success", title: "Novo agendamento pelo link: Fabi, terça 9h", href: `/agenda?d=${DATE}` });
    expect((await admin`select booked_via from appointments order by starts_at`).map((r) => r.booked_via)).toEqual(["public", null]);
    // reserva do pagar-agora: "Aguardando pagamento" em aviso de atenção; vencida (ou paga), volta ao aviso normal
    await admin`update appointments set public_hold_until = ${new Date(NOW.getTime() + 20 * 60_000)} where booked_via = 'public'`;
    const [held] = publicBookingAvisos(await list(), NOW);
    expect(held).toMatchObject({ tone: "warning", title: "Aguardando pagamento: Fabi, terça 9h" });
    await admin`update appointments set public_hold_until = null where booked_via = 'public'`;
    expect(publicBookingAvisos(await list(), NOW)[0]).toMatchObject({ tone: "success" });
    // já passou: sai do sino
    expect(await withTenant(A, (tx) => listRecentPublicBookings(tx, new Date("2030-05-15T12:00:00-03:00"), 7))).toEqual([]);
    await admin`update appointments set status = 'cancelled' where booked_via = 'public'`;
    expect(await list()).toEqual([]);
  });

  it("ticket usado de novo é recusado", async () => {
    const t = await ticketFor("+5511911110003");
    expect((await book(t)).ok).toBe(true);
    expect(await book(t, { time: "11:00" })).toMatchObject({ ok: false, code: "TICKET_INVALID" });
    expect(await count()).toBe(1);
  });

  it("ticket vencido ou desconhecido é recusado", async () => {
    const old = await ticketFor("+5511911110004", { expiresAt: later(-1) });
    expect(await book(old)).toMatchObject({ ok: false, code: "TICKET_INVALID" });
    expect(await book("nao-existe")).toMatchObject({ ok: false, code: "TICKET_INVALID" });
  });

  it("o mesmo ticket em paralelo agenda uma vez só", async () => {
    const t = await ticketFor("+5511911110005");
    const res = await Promise.all([book(t, { time: "09:00" }), book(t, { time: "11:00" })]);
    expect(res.filter((r) => r.ok)).toHaveLength(1);
    expect(res.find((r) => !r.ok)).toMatchObject({ code: "TICKET_INVALID" });
    expect(await count()).toBe(1);
  });

  it("horário fora dos livres (pausa, fora do expediente, passado, depois de 14 dias) é SLOT_TAKEN", async () => {
    const t = await ticketFor("+5511911110006");
    for (const over of [
      { time: "10:30" },
      { time: "15:00" },
      { time: "09:15" },
      { date: "2030-05-13", time: "09:00" },
      { date: "2030-06-04", time: "09:00" },
    ])
      expect(await book(t, over)).toMatchObject({ ok: false, code: "SLOT_TAKEN" });
    expect(await ticketUsed(t)).toBe(false);
    expect(await count()).toBe(0);
  });

  it("com confirmação ligada fica pending_confirmation; sem ela, confirmed", async () => {
    await admin`update tenants set public_needs_ok = true where id = ${A}`;
    expect(await book(await ticketFor("+5511911110007"))).toEqual({ ok: true, data: { status: "pending_confirmation", payUrl: null, pix: null } });
    await admin`update tenants set public_needs_ok = false where id = ${A}`;
    expect(await book(await ticketFor("+5511911110008"), { time: "11:00" })).toEqual({ ok: true, data: { status: "confirmed", payUrl: null, pix: null } });
    const rows = await admin`select status from appointments order by starts_at`;
    expect(rows.map((r) => r.status)).toEqual(["pending_confirmation", "confirmed"]);
    expect(booked).toHaveLength(2);
  });

  it("cliente nova exige nome (e o ticket continua valendo); com nome e aniversário, cria", async () => {
    const t = await ticketFor("+5511911110009");
    expect(await book(t, { name: undefined })).toMatchObject({ ok: false, code: "VALIDATION", field: "name" });
    expect(await ticketUsed(t)).toBe(false);
    expect((await book(t, { name: "  Carla   Dias ", birthday: { day: 29, month: 2 } })).ok).toBe(true);
    const [c] = await admin`select name, birth_day, birth_month, phone_e164 from clients`;
    expect(c).toMatchObject({ name: "Carla Dias", birth_day: 29, birth_month: 2, phone_e164: "+5511911110009" });
  });

  it("aniversário inválido é recusado", async () => {
    const t = await ticketFor("+5511911110010");
    expect(await book(t, { birthday: { day: 31, month: 4 } })).toMatchObject({ ok: false, code: "VALIDATION", field: "birthday" });
  });

  it("cliente existente (inclusive com o outro formato do nono dígito) é reaproveitada e o aniversário não é sobrescrito", async () => {
    await admin`insert into clients (tenant_id,name,phone_e164,birth_day,birth_month) values (${A},'Maria Silva','+551187654321',10,5)`;
    await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Sem Niver','+5511955550000')`;
    const t1 = await ticketFor("+5511987654321");
    expect((await book(t1, { name: undefined, birthday: { day: 1, month: 1 } })).ok).toBe(true);
    const t2 = await ticketFor("+5511955550000");
    expect((await book(t2, { time: "11:00", name: undefined, birthday: { day: 2, month: 3 } })).ok).toBe(true);
    const rows = await admin`select name, birth_day, birth_month from clients order by name`;
    expect(rows).toEqual([
      { name: "Maria Silva", birth_day: 10, birth_month: 5 },
      { name: "Sem Niver", birth_day: 2, birth_month: 3 },
    ]);
    expect(await count()).toBe(2);
  });

  it("cliente que pediu SAIR depois do código agenda na mesma ficha (a confirmação é por conta do envio)", async () => {
    await admin`insert into clients (tenant_id,name,phone_e164,opted_out_at) values (${A},'Bia Sair','+5511911112222', now())`;
    expect((await book(await ticketFor("+5511911112222"), { name: undefined })).ok).toBe(true);
    expect(await clientCount()).toBe(1);
  });

  it("serviço com sinal, escondido ou inexistente, e link desligado ou WhatsApp fora", async () => {
    const t = await ticketFor("+5511911110011");
    expect(await book(t, { serviceId: svcDeposit })).toMatchObject({ ok: false, code: "NEEDS_WHATSAPP" });
    expect(await book(t, { serviceId: svcHidden })).toMatchObject({ ok: false, code: "NOT_FOUND" });
    waOpen = false;
    expect(await book(t)).toMatchObject({ ok: false, code: "WHATSAPP_OFF" });
    waOpen = true;
    await admin`update tenants set public_booking_on = false where id = ${A}`;
    expect(await book(t)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await bookPublic("nao-existe", { ticket: t, serviceId: svc, date: DATE, time: "09:00" }, NOW, deps)).toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    });
    expect(await ticketUsed(t)).toBe(false);
    expect(await count()).toBe(0);
  });

  it("conta em só consulta ou encerrada: agendar e entrar na lista viram NOT_FOUND (link desligado)", async () => {
    const t = await ticketFor("+5511911110030");
    for (const col of ["read_only_since", "closed_at"]) {
      await admin.unsafe(`update tenants set ${col} = now() where id = '${A}'`);
      expect(await book(t)).toMatchObject({ ok: false, code: "NOT_FOUND" });
      expect(
        await joinWaitlistPublic("studio-ana", { ticket: t, serviceId: svc, weekdays: [2], shifts: ["manha"], name: "X" }, NOW, deps),
      ).toMatchObject({ ok: false, code: "NOT_FOUND" });
      await admin.unsafe(`update tenants set ${col} = null where id = '${A}'`);
    }
    expect(await ticketUsed(t)).toBe(false);
    expect(await count()).toBe(0);
  });

  it("quem marcou pelo link sai da lista de espera daquele serviço (e só dele)", async () => {
    const phone = "+5511911110040";
    const [c] = await admin`insert into clients (tenant_id,name,phone_e164) values (${A},'Gabi','+5511911110040') returning id`;
    const other = (await admin`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Outro',30,5000) returning id`)[0].id;
    await admin`insert into waitlist_entries (tenant_id,client_id,service_ids,expires_at) values (${A},${c.id},${[svc]},${later(60 * 24)})`;
    await admin`insert into waitlist_entries (tenant_id,client_id,service_ids,expires_at) values (${A},${c.id},${[other]},${later(60 * 24)})`;
    expect((await book(await ticketFor(phone))).ok).toBe(true);
    const [a] = await admin`select id from appointments`;
    const rows = await admin`select service_ids, status, appointment_id from waitlist_entries order by status`;
    expect(rows.map((r) => r.status)).toEqual(["booked", "waiting"]);
    expect(rows.find((r) => r.status === "booked")).toMatchObject({ service_ids: [svc], appointment_id: a.id });
    await admin`delete from services where id = ${other}`;
  });

  it("depois de gravar chama o aviso; se o aviso falhar, o agendamento fica", async () => {
    expect((await book(await ticketFor("+5511911110012"))).ok).toBe(true);
    const [a] = await admin`select id from appointments`;
    expect(booked).toEqual([a.id]);
    const res = await bookPublic(
      "studio-ana",
      { ticket: await ticketFor("+5511911110013"), serviceId: svc, date: DATE, time: "11:00", name: "Dani" },
      NOW,
      {
        whatsappOpen: async () => true,
        afterBooked: async () => {
          throw new Error("boom");
        },
      },
    );
    expect(res.ok).toBe(true);
    expect(await count()).toBe(2);
  });

  it("lista de espera pelo link: cria a cliente, grava source public e gasta o ticket", async () => {
    const t = await ticketFor("+5511911110014");
    const input = { ticket: t, serviceId: svc, weekdays: [2, 4], shifts: ["manha" as const], name: "Eva" };
    expect(await joinWaitlistPublic("studio-ana", input, NOW, deps)).toEqual({ ok: true, data: undefined });
    const [w] = await admin`select source, status, weekdays, shifts from waitlist_entries`;
    expect(w).toMatchObject({ source: "public", status: "waiting", weekdays: [2, 4], shifts: ["manha"] });
    expect(await joinWaitlistPublic("studio-ana", input, NOW, deps)).toMatchObject({ ok: false, code: "TICKET_INVALID" });
    // repetir com outro ticket do mesmo telefone: duplicada, e o ticket novo segue valendo
    const t2 = await ticketFor("+5511911110014");
    expect(await joinWaitlistPublic("studio-ana", { ...input, ticket: t2 }, NOW, deps)).toMatchObject({
      ok: false,
      code: "WAITLIST_DUPLICATE",
    });
    expect(await ticketUsed(t2)).toBe(false);
  });
});
