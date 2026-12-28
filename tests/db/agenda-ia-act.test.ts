// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";
import { fakePort } from "../fake-port";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-13T10:00:00-03:00"); // segunda
const DATE = "2030-05-15"; // quarta
const PHONE = "+5511911112222";

d("Agenda automática: gravação do 'sim' (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let act: typeof import("@/features/agenda-ia/act");
  let T: string, pro: string, cli: string, svc: string, dep: string, convo: string;
  const booked = vi.fn(async () => {});
  const sent: string[] = [];
  const deps = {
    afterBooked: booked,
    change: () => ({
      portFor: async () => fakePort({ sendText: async (_: string, text: string) => (sent.push(text), { id: `wa-${Math.random()}` }) }),
      push: null,
    }),
  };

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 3, onnotice: () => {} });
    act = await import("@/features/agenda-ia/act");
  });
  afterAll(async () => {
    await db`delete from tenants`;
    await db.end();
  });
  beforeEach(async () => {
    booked.mockClear();
    sent.length = 0;
    await db`delete from tenants`;
    T = (await db`insert into tenants (name, addon_agenda_automatica) values ('Conta', true) returning id`)[0]!.id;
    pro = (await db`insert into professionals (tenant_id, display_name) values (${T}, 'Eu') returning id`)[0]!.id;
    await db`insert into working_hours (tenant_id, professional_id, weekday, opens, closes) values (${T}, ${pro}, 3, '09:00', '18:00')`;
    cli = (await db`insert into clients (tenant_id, name, phone_e164) values (${T}, 'Ana', ${PHONE}) returning id`)[0]!.id;
    svc = (await db`insert into services (tenant_id, name, duration_min, price_cents) values (${T}, 'Limpeza', 60, 12000) returning id`)[0]!.id;
    dep = (await db`insert into services (tenant_id, name, duration_min, price_cents, deposit_required) values (${T}, 'Peeling', 60, 20000, true) returning id`)[0]!.id;
    convo = (await db`insert into ai_conversations (tenant_id, phone, client_id) values (${T}, ${PHONE}, ${cli}) returning id`)[0]!.id;
  });

  const book = (over: Record<string, unknown> = {}) => ({
    kind: "book",
    serviceIds: [svc],
    professionalId: pro,
    date: DATE,
    time: "10:00",
    priceCents: 12000,
    ...over,
  });
  const propose = (p: object, at = NOW) =>
    db`update ai_conversations set proposal = ${db.json(p as never)}, proposal_at = ${at} where id = ${convo}`;
  const run = (now = NOW, opts?: { dryRun?: boolean }) => act.runProposal(T, convo, now, deps, opts);
  const levels = (book: string, reschedule = "auto", cancel = "ask") =>
    db`insert into ai_agent_levels (tenant_id, professional_id, book, reschedule, cancel) values (${T}, ${pro}, ${book}, ${reschedule}, ${cancel})`;
  const appts = () => db`select * from appointments where tenant_id = ${T} order by starts_at`;
  const existing = async (extra: Record<string, unknown> = {}) => {
    const starts = new Date(`${DATE}T14:00:00-03:00`);
    const row = {
      tenant_id: T, client_id: cli, service_id: svc, professional_id: pro, starts_at: starts,
      ends_at: new Date(starts.getTime() + 3600_000), price_cents: 12000, status: "confirmed", ...extra,
    };
    return { id: (await db`insert into appointments ${db(row)} returning id`)[0]!.id as string, from: starts.toISOString() };
  };

  it("o 'sim' grava uma vez só, com autor IA", async () => {
    await propose(book());
    const [a, b] = await Promise.all([run(), run()]);
    expect([a.kind, b.kind].sort()).toEqual(["booked", "none"]);
    const rows = await appts();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ booked_via: "ai", status: "confirmed" });
    expect((await db`select author_kind from appointment_events where appointment_id = ${rows[0]!.id}`)[0]!.author_kind).toBe("ai");
    expect(booked).toHaveBeenCalledOnce();
  });

  it("horário tomado, proposta velha ou preço mudado não gravam", async () => {
    await existing({ starts_at: new Date(`${DATE}T10:00:00-03:00`), ends_at: new Date(`${DATE}T11:00:00-03:00`) });
    await propose(book());
    expect((await run()).kind).toBe("taken");
    await propose(book({ time: "11:00" }), new Date(NOW.getTime() - 31 * 60_000));
    expect((await run()).kind).toBe("expired");
    await propose(book({ time: "11:00", priceCents: 9000 }));
    expect((await run()).kind).toBe("expired");
    expect(await appts()).toHaveLength(1);
  });

  it("em 'Pede ok' fica esperando a pessoa", async () => {
    await levels("ask");
    await propose(book());
    expect((await run()).kind).toBe("awaiting");
    expect((await appts())[0]).toMatchObject({ awaiting_owner: true, status: "pending_confirmation" });
  });

  it("sinal com Pix segura o horário; sem meio de receber chama a pessoa", async () => {
    await propose(book({ serviceIds: [dep], priceCents: 20000 }));
    expect((await run()).kind).toBe("handoff");
    expect(await appts()).toHaveLength(0);
    await db`update tenants set pix_key = 'conta@teste.com' where id = ${T}`;
    await propose(book({ serviceIds: [dep], priceCents: 20000 }));
    const out = await run();
    expect(out).toMatchObject({ kind: "payment", pix: { amountCents: 6000 } });
    expect((await appts())[0]!.public_hold_until).not.toBeNull();
  });

  it("remarca dentro do prazo mantendo preço; fora do prazo vira pedido", async () => {
    const a = await existing();
    await propose({ kind: "move", appointmentId: a.id, from: a.from, date: DATE, time: "16:00" });
    expect((await run()).kind).toBe("moved");
    let [row] = await appts();
    expect(row).toMatchObject({ price_cents: 12000, professional_id: pro, status: "confirmed" });
    expect((row!.starts_at as Date).toISOString()).toBe(new Date(`${DATE}T16:00:00-03:00`).toISOString());

    const late = new Date(`${DATE}T08:00:00-03:00`);
    await propose({ kind: "move", appointmentId: a.id, from: (row!.starts_at as Date).toISOString(), date: DATE, time: "17:00" }, late);
    expect((await run(late)).kind).toBe("requested");
    [row] = await appts();
    expect(row).toMatchObject({ status: "reschedule_requested", reschedule_pref_time: "17:00" });
    expect(row!.ai_request_at).not.toBeNull();
    expect(row!.link_request_at).toBeNull();
  });

  it("cancelar sozinha só sem dinheiro; com valor pago vira pedido; 'Não faz' chama a pessoa", async () => {
    await levels("auto", "off", "auto");
    const a = await existing();
    await db`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions) values (${T}, ${cli}, ${a.id}, 'payment', 3000, 0)`;
    await propose({ kind: "cancel", appointmentId: a.id, from: a.from });
    expect((await run()).kind).toBe("requested");
    await propose({ kind: "move", appointmentId: a.id, from: a.from, date: DATE, time: "16:00" });
    expect((await run()).kind).toBe("handoff");
    await db`delete from client_ledger where tenant_id = ${T}`;
    await db`update appointments set status = 'confirmed', cancel_asked_at = null where id = ${a.id}`;
    await propose({ kind: "cancel", appointmentId: a.id, from: a.from });
    expect((await run()).kind).toBe("cancelled");
    expect((await appts())[0]!.status).toBe("cancelled");
  });

  it("horário de outro cliente não é tocado", async () => {
    const other = (await db`insert into clients (tenant_id, name, phone_e164) values (${T}, 'Outra', '+5511933334444') returning id`)[0]!.id;
    const a = await existing({ client_id: other });
    await propose({ kind: "cancel", appointmentId: a.id, from: a.from });
    expect((await run()).kind).toBe("closed");
    expect((await appts())[0]!.status).toBe("confirmed");
  });

  it("quem ainda não é cliente vira cliente ao confirmar, com a conversa", async () => {
    await db`delete from clients where tenant_id = ${T}`;
    convo = (await db`insert into ai_conversations (tenant_id, phone) values (${T}, '+5511955556666') returning id`)[0]!.id;
    await db`insert into ai_guest_messages (tenant_id, conversation_id, direction, body) values (${T}, ${convo}, 'in', 'quero marcar')`;
    await propose(book({ name: "Bia" }));
    expect((await run()).kind).toBe("booked");
    const [c] = await db`select id, name from clients where tenant_id = ${T}`;
    expect(c!.name).toBe("Bia");
    expect(await db`select body from messages where client_id = ${c!.id}`).toHaveLength(1);
    expect(await db`select 1 from ai_guest_messages where tenant_id = ${T}`).toHaveLength(0);
  });

  it("modo teste não deixa rastro", async () => {
    await db`delete from clients where tenant_id = ${T}`;
    convo = (await db`insert into ai_conversations (tenant_id, phone) values (${T}, '+5511955556666') returning id`)[0]!.id;
    await propose(book({ name: "Bia" }));
    expect((await run(NOW, { dryRun: true })).kind).toBe("booked");
    for (const t of ["appointments", "clients", "messages", "payments_online"])
      expect(await db`select 1 from ${db(t)} where tenant_id = ${T}`).toHaveLength(0);
    expect(booked).not.toHaveBeenCalled();
  });

  it("sinal vencido de quem marcou com a IA avisa o cliente", async () => {
    await db`update tenants set pix_key = 'conta@teste.com' where id = ${T}`;
    await propose(book({ serviceIds: [dep], priceCents: 20000 }));
    await run();
    const { releaseExpiredHolds } = await import("@/features/public-booking/holds");
    const later = new Date(NOW.getTime() + 3 * 3600_000);
    expect(await releaseExpiredHolds(later, null, deps.change().portFor)).toEqual({ released: 1 });
    expect(sent.at(-1)).toContain("o sinal não chegou");
  });
});
