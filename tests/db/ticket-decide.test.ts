// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";
import type { DecideDeps } from "@/features/chamados/agente/decide";

const sent = vi.hoisted(() => [] as string[]);
vi.mock("@/features/messaging/evolution", () => ({
  messagingForInstance: () => {
    const sendText = async (_to: string, text: string) => {
      sent.push(text);
      return { id: `td${sent.length}` };
    };
    return { sendText, sendNotice: (to: string, n: { text: string }) => sendText(to, n.text) };
  },
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("decisão sobre a sugestão de um chamado (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let mod: typeof import("@/features/chamados/agente/decide");
  let write: typeof import("@/features/chamados/admin-write");
  let A = "";
  let B = "";
  let OWNER = "";
  let PRO = "";
  const services = new Map<string, string>();
  let hour = 0;
  let phones = 0;

  const now = new Date("2026-11-09T15:00:00Z");
  const HOUR = 3_600_000;
  /** 23h em Brasília: o silêncio vai até as 06h (09:00Z). */
  const night = new Date("2026-11-10T02:00:00Z");
  const sixAm = new Date("2026-11-10T09:00:00Z");
  const DRAFT = "Reconecte o WhatsApp em Ajustes.";
  const SEEN = "2026-11-09T14:00:00.123456Z";

  const waState = vi.fn<DecideDeps["waState"]>();
  const sendPasswordReset = vi.fn<DecideDeps["sendPasswordReset"]>();
  const deps: DecideDeps = { waState, sendPasswordReset };

  type Suggest = {
    result?: string;
    fix?: string | null;
    draft?: string | null;
    status?: string;
    openedBy?: string;
  };
  /** Chamado com uma mensagem do cliente e a sugestão esperando aprovação. */
  async function suggestion(o: Suggest = {}): Promise<{ ticket: string; number: number; run: string }> {
    const status = o.status ?? "open";
    const [t] = await admin`insert into support_tickets
      (tenant_id, source, title, status, resolved_at, opened_by, phone, phone_key)
      values (${A}, 'app', 'Dúvida', ${status}, ${status === "resolved" ? now : null}, ${o.openedBy ?? OWNER},
        '+5512992180000', '1292180000')
      returning id, number`;
    // Como texto: um parâmetro timestamptz passaria por Date e perderia os microssegundos
    await admin`insert into support_ticket_messages (ticket_id, tenant_id, author, body, created_at)
      values (${t!.id}, ${A}, 'customer', 'não sai a confirmação', ${SEEN}::text::timestamptz)`;
    const [r] = await admin`insert into support_ticket_runs
      (ticket_id, trigger, status, result, cause, fix, draft, decision, seen_until)
      values (${t!.id}, 'opened', 'done', ${o.result ?? "resolvido"}, 'WhatsApp caiu.', ${o.fix ?? null},
        ${o.draft === undefined ? DRAFT : o.draft}, 'waiting', ${SEEN}::text::timestamptz)
      returning id`;
    return { ticket: t!.id as string, number: Number(t!.number), run: r!.id as string };
  }

  /** Um microssegundo depois do que a investigação leu. */
  const customerWrites = (ticket: string) =>
    admin`insert into support_ticket_messages (ticket_id, tenant_id, author, body, created_at)
      values (${ticket}, ${A}, 'customer', 'continua', '2026-11-09T14:00:00.123457Z'::timestamptz)`;

  const approve = (run: string, body = DRAFT, over: Partial<DecideDeps> = {}, when = now) =>
    mod.approveSuggestion({ runId: run, body, userId: OWNER, now: when }, { ...deps, ...over });
  const teamMessages = (ticket: string) =>
    admin`select body, wa_kind, wa_status from support_ticket_messages where ticket_id = ${ticket} and author = 'team'`;
  const runRow = async (run: string) => (await admin`select * from support_ticket_runs where id = ${run}`)[0]!;
  const retryAt = async (id: string): Promise<Date | null> =>
    (await admin`select booking_retry_at from appointments where id = ${id}`)[0]!.booking_retry_at;

  async function salon(name: string): Promise<string> {
    const [t] = await admin`insert into tenants (name, whatsapp_instance) values (${name}, ${`td-${name}`}) returning id`;
    const [s] = await admin`insert into services (tenant_id, name, duration_min, price_cents)
      values (${t!.id}, 'Gel', 60, 10000) returning id`;
    services.set(t!.id, s!.id);
    return t!.id as string;
  }

  async function user(id: string, tenant: string, role: string) {
    await admin`insert into "user" (id, name, email) values (${id}, 'Teste', ${`${id}@t.test`})`;
    const [p] = await admin`insert into professionals (tenant_id, display_name) values (${tenant}, 'Ana') returning id`;
    await admin`insert into memberships (user_id, tenant_id, role, professional_id)
      values (${id}, ${tenant}, ${role}, ${p!.id})`;
  }

  /** Horário futuro com a confirmação que falhou, cada um numa hora. */
  async function failedBooking(tenant = A, reason = "offline", retry: Date | null = null, at?: Date): Promise<string> {
    const [c] = await admin`insert into clients (tenant_id, name, phone_e164)
      values (${tenant}, 'Bia', ${`+55119${String(70000000 + ++phones)}`}) returning id`;
    const start = at ?? new Date(now.getTime() + (24 + ++hour * 2) * HOUR);
    const [a] = await admin`insert into appointments
      (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status, booking_retry_at)
      values (${tenant}, ${c!.id}, ${services.get(tenant)!}, ${start}, ${new Date(start.getTime() + HOUR)},
        10000, 'pending_confirmation', ${retry})
      returning id`;
    await admin`insert into message_send_failures (tenant_id, appointment_id, kind, reason, first_at, last_at)
      values (${tenant}, ${a!.id}, 'booking', ${reason}, ${now}, ${now})`;
    return a!.id as string;
  }

  const cleanupTickets = () => admin`delete from support_tickets`;

  async function cleanup() {
    await cleanupTickets();
    await admin`truncate tenants cascade`;
    await admin`delete from "user" where id like 'td-%'`;
  }

  beforeAll(async () => {
    assertTestDatabase();
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    mod = await import("@/features/chamados/agente/decide");
    write = await import("@/features/chamados/admin-write");
  });
  beforeEach(async () => {
    await cleanup();
    hour = 0;
    services.clear();
    sent.length = 0;
    waState.mockReset().mockResolvedValue("open");
    sendPasswordReset.mockReset().mockResolvedValue(true);
    A = await salon("A");
    B = await salon("B");
    OWNER = `td-owner-${A}`;
    PRO = `td-pro-${A}`;
    await user(OWNER, A, "owner");
    await user(PRO, A, "professional");
  });
  afterAll(async () => {
    await cleanup();
    await admin.end();
  });

  it.each([
    ["falta_dado", "ask", "waiting"],
    ["defeito", "reply", "in_progress"],
    ["resolvido", "check", "waiting"],
    ["nada_errado", "check", "waiting"],
  ])("%s envia %s, põe na fila e grava a aprovação", async (result, kind, status) => {
    const s = await suggestion({ result });
    expect(await approve(s.run, `  ${DRAFT}  `)).toEqual({
      ok: true,
      tenantId: A,
      openedBy: OWNER,
      number: s.number,
      edited: false,
      kind,
    });
    expect(await teamMessages(s.ticket)).toMatchObject([{ wa_kind: kind, wa_status: "pending" }]);
    expect((await admin`select status from support_tickets where id = ${s.ticket}`)[0]!.status).toBe(status);
    expect(await runRow(s.run)).toMatchObject({ decision: "approved", decided_by: OWNER, decided_at: now });
  });

  it("texto editado grava edited, o enviado e o sugerido", async () => {
    const s = await suggestion();
    expect(await approve(s.run, "Outro texto.")).toMatchObject({ ok: true, edited: true });
    expect(await runRow(s.run)).toMatchObject({ decision: "edited", draft: DRAFT, sent_body: "Outro texto." });
    expect(await teamMessages(s.ticket)).toMatchObject([{ body: "Outro texto." }]);
  });

  it("dois toques ao mesmo tempo deixam uma mensagem na fila", async () => {
    const s = await suggestion();
    const both = await Promise.all([approve(s.run), approve(s.run)]);
    expect(both.map((r) => (r.ok ? "ok" : r.error)).sort()).toEqual(["gone", "ok"]);
    expect(await teamMessages(s.ticket)).toHaveLength(1);
  });

  it("mensagem do cliente antes do toque recusa, sem conserto nem fila", async () => {
    const s = await suggestion({ fix: "link_senha" });
    await customerWrites(s.ticket);
    expect(await approve(s.run)).toEqual({ ok: false, error: "stale" });
    expect(sendPasswordReset).not.toHaveBeenCalled();
    expect(await teamMessages(s.ticket)).toEqual([]);
    expect((await runRow(s.run)).decision).toBe("waiting");
  });

  it("mensagem do cliente entre a conferência e a gravação desfaz tudo", async () => {
    const booking = await failedBooking();
    const s = await suggestion({ fix: "reenviar_confirmacoes" });
    const late = async () => {
      await customerWrites(s.ticket);
      return "open" as const;
    };
    expect(await approve(s.run, DRAFT, { waState: late })).toEqual({ ok: false, error: "stale" });
    expect(await teamMessages(s.ticket)).toEqual([]);
    expect(await retryAt(booking)).toBeNull();
    expect((await runRow(s.run)).decision).toBe("waiting");
  });

  it("so_equipe não se aprova, chamado resolvido está fechado e id desconhecido sumiu", async () => {
    const team = await suggestion({ result: "so_equipe", draft: null });
    expect(await approve(team.run)).toEqual({ ok: false, error: "gone" });
    const closed = await suggestion({ status: "resolved" });
    expect(await approve(closed.run)).toEqual({ ok: false, error: "closed" });
    expect(await approve("00000000-0000-0000-0000-000000000001")).toEqual({ ok: false, error: "gone" });
    expect(await teamMessages(closed.ticket)).toEqual([]);
  });

  it("reenvio marca só os horários deste salão que ainda podem ser reenviados", async () => {
    const mine = [await failedBooking(), await failedBooking(A, "quota")];
    const refused = await failedBooking(A, "rejected");
    const other = await failedBooking(B);
    const s = await suggestion({ fix: "reenviar_confirmacoes" });
    expect(await approve(s.run)).toMatchObject({ ok: true });
    expect(waState).toHaveBeenCalledWith(A);
    for (const id of mine) expect(await retryAt(id)).toEqual(now);
    expect(await retryAt(refused)).toBeNull();
    expect(await retryAt(other)).toBeNull();
  });

  it("horário com nova tentativa já marcada sai uma vez só", async () => {
    const id = await failedBooking(A, "transient", new Date(now.getTime() + 5 * 60_000));
    const s = await suggestion({ fix: "reenviar_confirmacoes" });
    expect(await approve(s.run)).toMatchObject({ ok: true });
    expect(await retryAt(id)).toEqual(now);
    const { sendDueBookingRetries } = await import("@/features/messaging/booking-send");
    const rounds = await Promise.all([sendDueBookingRetries(A, now), sendDueBookingRetries(A, now)]);
    expect(rounds[0].sent + rounds[1].sent).toBe(1);
    // A hora que estava marcada antes também não reenvia
    expect(await sendDueBookingRetries(A, new Date(now.getTime() + 10 * 60_000))).toEqual({ sent: 0, failed: 0 });
    expect(sent).toHaveLength(1);
  });

  it("aprovado às 23h, o reenvio fica para as 06h e o horário anterior a isso fica de fora", async () => {
    const early = await failedBooking(A, "offline", null, new Date("2026-11-10T08:00:00Z"));
    const later = await failedBooking(A, "offline", null, new Date("2026-11-10T12:00:00Z"));
    const s = await suggestion({ fix: "reenviar_confirmacoes" });
    expect(await approve(s.run, DRAFT, {}, night)).toMatchObject({ ok: true });
    expect(await retryAt(later)).toEqual(sixAm);
    expect(await retryAt(early)).toBeNull();
  });

  it("às 23h, só com horário antes das 06h: fix_unavailable e nada gravado", async () => {
    const early = await failedBooking(A, "offline", null, new Date("2026-11-10T08:00:00Z"));
    const s = await suggestion({ fix: "reenviar_confirmacoes" });
    expect(await approve(s.run, DRAFT, {}, night)).toEqual({ ok: false, error: "fix_unavailable" });
    expect(await teamMessages(s.ticket)).toEqual([]);
    expect(await retryAt(early)).toBeNull();
    expect((await runRow(s.run)).decision).toBe("waiting");
  });

  it("o que o dono digita no celular dispensa a sugestão: aprovar depois não envia nada", async () => {
    const { dbTicketPort } = await import("@/features/chamados/whatsapp");
    const type = (id: string) => dbTicketPort().ownerSpoke("+5512992180000", { text: "já vi", externalId: id }, now);
    const s = await suggestion();
    await type("td-owner-spoke-1");
    expect(await runRow(s.run)).toMatchObject({ decision: "manual", decided_by: null, decided_at: now });
    expect(await approve(s.run)).toEqual({ ok: false, error: "gone" });
    // Só a mensagem digitada, que já saiu pelo celular
    expect(await teamMessages(s.ticket)).toMatchObject([{ body: "já vi", wa_status: "none" }]);

    await cleanupTickets();
    const late = await suggestion();
    await customerWrites(late.ticket);
    await type("td-owner-spoke-2");
    expect((await runRow(late.run)).decision).toBe("superseded");
  });

  it("sugestão trocada por uma mais nova entre a leitura e o toque é vencida, não sumida", async () => {
    const s = await suggestion({ fix: "link_senha" });
    const replace = async () => {
      await admin`update support_ticket_runs set decision = 'superseded' where id = ${s.run}`;
      await admin`insert into support_ticket_runs (ticket_id, trigger, status, seen_until, started_at)
        select ticket_id, 'reply', 'running', seen_until, started_at + interval '1 minute'
        from support_ticket_runs where id = ${s.run}`;
      return true;
    };
    expect(await approve(s.run, DRAFT, { sendPasswordReset: replace })).toEqual({ ok: false, error: "stale" });
    expect(await approve(s.run)).toEqual({ ok: false, error: "stale" });
    expect(await teamMessages(s.ticket)).toEqual([]);
  });

  it.each([
    ["sem horário para reenviar", async () => {}],
    ["com o WhatsApp desconectado", async () => void waState.mockResolvedValue("close")],
    ["sem conseguir conferir o WhatsApp", async () => void waState.mockRejectedValue(new Error("caiu"))],
  ])("reenvio %s: fix_unavailable e nada gravado", async (name, arrange) => {
    const booking = name === "sem horário para reenviar" ? null : await failedBooking();
    await arrange();
    const s = await suggestion({ fix: "reenviar_confirmacoes" });
    expect(await approve(s.run)).toEqual({ ok: false, error: "fix_unavailable" });
    expect(await teamMessages(s.ticket)).toEqual([]);
    if (booking) expect(await retryAt(booking)).toBeNull();
    expect((await runRow(s.run)).decision).toBe("waiting");
  });

  it("link de senha vai para o salão do chamado quando a dona é comprovada", async () => {
    const s = await suggestion({ fix: "link_senha" });
    expect(await approve(s.run)).toMatchObject({ ok: true });
    expect(sendPasswordReset.mock.calls).toEqual([[A]]);
    expect(await teamMessages(s.ticket)).toHaveLength(1);
  });

  it("link de senha que falha não grava mensagem", async () => {
    sendPasswordReset.mockResolvedValue(false);
    const s = await suggestion({ fix: "link_senha" });
    expect(await approve(s.run)).toEqual({ ok: false, error: "fix_unavailable" });
    expect(await teamMessages(s.ticket)).toEqual([]);
    expect((await runRow(s.run)).decision).toBe("waiting");
  });

  it("quem abriu não é mais a dona: nem manda o link", async () => {
    const s = await suggestion({ fix: "link_senha", openedBy: PRO });
    expect(await approve(s.run)).toEqual({ ok: false, error: "fix_unavailable" });
    expect(sendPasswordReset).not.toHaveBeenCalled();
    expect(await teamMessages(s.ticket)).toEqual([]);
  });

  it("resposta manual dispensa a sugestão; se já estava vencida, fica superseded", async () => {
    const s = await suggestion();
    await write.teamWrite(s.number, "reply", OWNER, "Já vi.", now);
    expect(await runRow(s.run)).toMatchObject({ decision: "manual", decided_by: OWNER, sent_body: null });
    expect(await approve(s.run)).toEqual({ ok: false, error: "gone" });

    const late = await suggestion();
    await customerWrites(late.ticket);
    await write.teamWrite(late.number, "reply", OWNER, "Já vi.", now);
    expect((await runRow(late.run)).decision).toBe("superseded");
  });

  it("descartar vale uma vez e nada sai", async () => {
    const s = await suggestion();
    expect(await mod.rejectSuggestion(s.run, OWNER, now)).toBe(true);
    expect(await mod.rejectSuggestion(s.run, OWNER, now)).toBe(false);
    expect(await runRow(s.run)).toMatchObject({ decision: "rejected", decided_by: OWNER });
    expect(await approve(s.run)).toEqual({ ok: false, error: "gone" });
    expect(await teamMessages(s.ticket)).toEqual([]);
  });
});
