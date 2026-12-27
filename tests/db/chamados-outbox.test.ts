// @vitest-environment node
import { randomInt, randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { OutboxDeps } from "@/features/chamados/outbox";
import { autoClosedBody, noticeText, NUDGE_BODY } from "@/features/chamados/texts";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("avisos dos chamados: fila, encerramento e retenção (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let outbox: typeof import("@/features/chamados/outbox");
  let nudge: typeof import("@/features/chamados/nudge");
  let write: typeof import("@/features/chamados/admin-write");
  let retention: typeof import("@/features/retention/run");
  const tenants: string[] = [];
  const users: string[] = [];
  const phones: string[] = [];
  let team = "";
  const sent: [string, string][] = [];

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    outbox = await import("@/features/chamados/outbox");
    nudge = await import("@/features/chamados/nudge");
    write = await import("@/features/chamados/admin-write");
    retention = await import("@/features/retention/run");
    team = `cham-out-${randomUUID()}`;
    users.push(team);
    await db`insert into "user" (id, name, email) values (${team}, 'Dono', ${team + "@t.test"})`;
  });
  // A fila é global: o que sobrou de outro arquivo (ou do teste anterior) não pode entrar na conta
  beforeEach(async () => {
    sent.length = 0;
    await db`update support_ticket_messages set wa_status = 'skipped' where wa_status in ('pending', 'sending')`;
    await db`delete from support_tickets where status = 'waiting'`;
  });
  afterAll(async () => {
    await db`delete from support_tickets where phone in ${db(phones)}`;
    await db`delete from bolha_messages where phone in ${db(phones)}`;
    await db`delete from bolha_contacts where phone in ${db(phones)}`;
    if (tenants.length) await db`delete from tenants where id in ${db(tenants)}`;
    await db`delete from "user" where id in ${db(users)}`;
    await db.end();
  });

  function newPhone(): string {
    const phone = `+55129${randomInt(10_000_000, 99_999_999)}`;
    phones.push(phone);
    return phone;
  }
  async function ticket(phone: string | null = newPhone(), status = "open") {
    const [t] = await db`
      insert into support_tickets (phone, phone_key, source, title, status, resolved_at)
      values (${phone}, ${phone ? phone.slice(3, 5) + phone.slice(6) : "1200000000"}, 'whatsapp', 'Lembrete não sai',
        ${status}, ${status === "resolved" ? db`now()` : null})
      returning id, number`;
    return { id: t!.id as string, number: Number(t!.number), phone };
  }
  const send = (n: number, kind: "reply" | "ask" | "resolve" | "check" = "reply", body = "Já voltou") =>
    write.teamWrite(n, kind, team, body, new Date());
  const messages = (n: number) => db`
    select m.* from support_ticket_messages m join support_tickets t on t.id = m.ticket_id
    where t.number = ${n} order by m.created_at, m.id`;
  const row = async (n: number) => (await db`select * from support_tickets where number = ${n}`)[0]!;
  const deps = (over: Partial<OutboxDeps> = {}): OutboxDeps => ({
    state: async () => "open",
    port: {
      sendText: async (to: string, text: string) => {
        sent.push([to, text]);
        return { id: null };
      },
    },
    optedOut: outbox.isOptedOut,
    now: () => new Date(),
    pause: async () => {},
    ...over,
  });

  it("envio da equipe nasce na fila só quando o chamado tem telefone", async () => {
    const [withPhone, without] = [await ticket(), await ticket(null)];
    await send(withPhone.number);
    await send(without.number);
    expect((await messages(withPhone.number)).map((m) => m.wa_status)).toEqual(["pending"]);
    expect((await messages(without.number)).map((m) => m.wa_status)).toEqual(["none"]);
  });

  it("envia, grava no histórico como aviso, devolve a conversa e não repete", async () => {
    const { number, phone } = await ticket();
    // O contato do WhatsApp está sem o nono dígito: é a mesma pessoa
    const jid = `+55${phone!.slice(3, 5)}${phone!.slice(6)}`;
    phones.push(jid);
    await db`insert into bolha_contacts (phone, human_until) values (${jid}, now() + interval '12 hours')`;
    await send(number, "ask", "Qual tela?");
    for (let i = 0; i < 2; i++) await outbox.runTicketOutbox(deps());

    const text = `Sobre o chamado #${number}:\nQual tela?\n\nMe responde por aqui que eu encaminho.`;
    expect(sent).toEqual([[phone, text]]);
    expect((await messages(number))[0]).toMatchObject({ wa_status: "sent", wa_attempts: 0 });
    const history = await db`select phone, role, kind, text from bolha_messages where phone in ${db([phone!, jid])}`;
    expect(history).toEqual([{ phone: jid, role: "out", kind: "notice", text }]);
    expect((await db`select human_until from bolha_contacts where phone = ${jid}`)[0]!.human_until).toBeNull();
  });

  /** Chamado de salão respondido no sistema (`in_app`); `closed` = salão com a conta encerrada. */
  async function inSystem({ inApp = true, closed = false } = {}) {
    const [{ id: tid }] = await db`insert into tenants (name, closed_at)
      values ('Salão Sistema', ${closed ? db`now()` : null}) returning id`;
    tenants.push(tid);
    const t = await ticket();
    await db`update support_tickets set tenant_id = ${tid}, in_app = ${inApp} where id = ${t.id}`;
    return t;
  }

  it.each(["reply", "ask", "check", "resolve"] as const)(
    "%s de quem responde no sistema: aviso com link, sem o texto da equipe",
    async (kind) => {
      const { number, phone } = await inSystem();
      await send(number, kind, "Segredo da equipe");
      await outbox.runTicketOutbox(deps());
      expect(sent).toEqual([[phone, noticeText(kind, number)]]);
      expect(sent[0]![1]).not.toContain("Segredo da equipe");
    },
  );

  it.each([{ inApp: false }, { closed: true }])("sem acesso ao sistema (%o): sai o texto da equipe", async (over) => {
    const { number } = await inSystem(over);
    await send(number, "reply", "Já voltou");
    await outbox.runTicketOutbox(deps());
    expect(sent.map(([, text]) => text)).toEqual([`Sobre o chamado #${number}:\nJá voltou`]);
  });

  it("o dono assumiu pelo celular depois de escrever no Admin: o silêncio continua", async () => {
    const { number, phone } = await ticket();
    await send(number);
    await db`insert into bolha_contacts (phone, human_until) values (${phone}, now() + interval '12 hours')`;
    await db`insert into bolha_messages (id, phone, role, kind, text, created_at)
      values (${randomUUID()}, ${phone}, 'out', 'person', 'já te ligo', now() + interval '1 second')`;
    await outbox.runTicketOutbox(deps());
    expect(sent).toHaveLength(1);
    expect((await db`select human_until from bolha_contacts where phone = ${phone}`)[0]!.human_until).not.toBeNull();
  });

  it("cria o contato se faltar", async () => {
    const { number, phone } = await ticket();
    await send(number);
    await outbox.runTicketOutbox(deps());
    expect(await db`select 1 from bolha_contacts where phone = ${phone}`).toHaveLength(1);
    expect(await db`select 1 from bolha_messages where phone = ${phone} and kind = 'notice'`).toHaveLength(1);
  });

  it("duas rodadas em paralelo: um envio", async () => {
    const { number } = await ticket();
    await send(number);
    await Promise.all([outbox.runTicketOutbox(deps()), outbox.runTicketOutbox(deps())]);
    expect(sent).toHaveLength(1);
  });

  it("a segunda mensagem do chamado não passa na frente da primeira", async () => {
    const { number } = await ticket();
    await send(number, "reply", "primeira");
    await send(number, "reply", "segunda");
    const { MessagingTransientError } = await import("@/features/messaging/port");
    const failing = deps({
      port: {
        sendText: async () => {
          throw new MessagingTransientError("500");
        },
      },
    });
    await outbox.runTicketOutbox(failing);
    expect((await messages(number)).map((m) => [m.wa_status, m.wa_attempts])).toEqual([
      ["pending", 1],
      ["pending", 0],
    ]);
    await outbox.runTicketOutbox(deps());
    expect(sent.map(([, text]) => text.split("\n")[1])).toEqual(["primeira", "segunda"]);
  });

  it.each(["open", "in_progress"])("'check' por teamWriteTx num chamado %s: passa a esperar", async (status) => {
    const { getDb } = await import("@/db/client");
    const { number } = await ticket(newPhone(), status);
    await getDb().transaction((tx) => write.teamWriteTx(tx, number, "check", team, "Reconecte.", new Date()));
    expect(await row(number)).toMatchObject({ status: "waiting", waiting_since: null });
    expect((await messages(number)).map((m) => [m.author, m.wa_kind, m.wa_status])).toEqual([["team", "check", "pending"]]);
  });

  it("'Enviar de novo' num check que falhou: só com o chamado ainda esperando", async () => {
    const { number } = await ticket();
    await send(number, "check", "Reconecte.");
    const [m] = await messages(number);
    const fail = () => db`update support_ticket_messages set wa_status = 'failed' where id = ${m!.id}`;
    await fail();
    expect(await write.teamRetry(m!.id, new Date())).toEqual({ tenantId: null });
    await fail();
    await send(number, "reply");
    expect(await write.teamRetry(m!.id, new Date())).toBe("not_waiting");
  });

  it("PARAR: fica como pulada, sem envio", async () => {
    const { number, phone } = await ticket();
    await db`insert into bolha_contacts (phone, opted_out_at) values (${phone}, now())`;
    await send(number);
    await outbox.runTicketOutbox(deps());
    expect(sent).toEqual([]);
    expect((await messages(number))[0]!.wa_status).toBe("skipped");
  });

  it("presa em envio e velha na fila falham sem envio; 'Enviar de novo' sai mesmo depois de 24 h", async () => {
    const [stuck, old] = [await ticket(), await ticket()];
    await send(stuck.number);
    await db`update support_ticket_messages set wa_status = 'sending', wa_claimed_at = now() - interval '6 minutes'
      where ticket_id = ${stuck.id}`;
    await send(old.number);
    await db`update support_ticket_messages set created_at = now() - interval '30 hours', wa_attempts = 3
      where ticket_id = ${old.id}`;
    await outbox.runTicketOutbox(deps());
    expect(sent).toEqual([]);
    expect((await messages(stuck.number))[0]!.wa_status).toBe("failed");
    const [failed] = await messages(old.number);
    expect(failed!.wa_status).toBe("failed");

    expect(await write.teamRetry(failed!.id, new Date())).toEqual({ tenantId: null });
    expect(await write.teamRetry(failed!.id, new Date())).toBeNull();
    // Número fora do ar depois do reenvio: continua contando as 24 h a partir do toque
    const { MessagingOfflineError } = await import("@/features/messaging/port");
    await outbox.runTicketOutbox(
      deps({
        port: {
          sendText: async () => {
            throw new MessagingOfflineError("404");
          },
        },
      }),
    );
    expect((await messages(old.number))[0]).toMatchObject({ wa_status: "pending", wa_attempts: 0 });
    await outbox.runTicketOutbox(deps());
    expect(sent).toHaveLength(1);
    expect((await messages(old.number))[0]!.wa_status).toBe("sent");
  });

  /** Chamado em "Esperando você" há `days` dias. */
  async function waiting(days: number, phone: string | null = newPhone()) {
    const t = await ticket(phone);
    await db`update support_tickets set status = 'waiting', waiting_since = null,
      status_changed_at = now() - make_interval(days => ${days}::int) where id = ${t.id}`;
    return t;
  }

  it("encerra depois de 7 dias sem resposta, com aviso; quem escreveu fica", async () => {
    const [quiet, noPhone, recent, wrote] = [await waiting(8), await waiting(8, null), await waiting(6), await waiting(8)];
    // Qualquer assunto, mesmo sem o nono dígito
    const jid = `+55${wrote.phone!.slice(3, 5)}${wrote.phone!.slice(6)}`;
    phones.push(jid);
    await db`insert into bolha_contacts (phone) values (${jid})`;
    await db`insert into bolha_messages (id, phone, role, kind, text) values (${randomUUID()}, ${jid}, 'in', 'text', 'oi')`;

    expect(await outbox.autoCloseTickets(new Date())).toBe(2);
    expect(await outbox.autoCloseTickets(new Date())).toBe(0);
    for (const t of [recent, wrote]) expect((await row(t.number)).status).toBe("waiting");
    expect(await row(quiet.number)).toMatchObject({ status: "resolved", waiting_since: null });
    expect((await row(quiet.number)).resolved_at).not.toBeNull();
    expect((await messages(quiet.number)).map((m) => [m.author, m.wa_kind, m.wa_status])).toEqual([
      ["system", "auto_close", "pending"],
    ]);
    expect((await messages(noPhone.number))[0]!.wa_status).toBe("none");
  });

  /** A pergunta do chamado, escrita há 8 dias. `sent` = dias desde que saiu (ou desde o toque que falhou). */
  async function ask(ticketId: string, status: string, o: { sent?: number; read?: boolean } = {}, kind = "ask") {
    await db`insert into support_ticket_messages (ticket_id, tenant_id, author, body, wa_kind, wa_status,
        wa_claimed_at, read_at, created_at)
      select id, tenant_id, 'team', 'Qual tela?', ${kind}, ${status},
        ${o.sent === undefined ? null : db`now() - make_interval(days => ${o.sent}::int)`},
        ${o.read ? db`now() - interval '8 days'` : null}, now() - interval '8 days'
      from support_tickets where id = ${ticketId}`;
  }

  it("pergunta que saiu há mais de 7 dias, ou só no app: encerra", async () => {
    const [wa, app] = [await waiting(8), await waiting(8, null)];
    await ask(wa.id, "sent", { sent: 8 });
    await ask(app.id, "none");
    expect(await outbox.autoCloseTickets(new Date())).toBe(2);
  });

  it("'deu certo por aí?' enviado há 8 dias sem resposta: encerra; ainda na fila, não", async () => {
    const [sentCheck, queued] = [await waiting(8), await waiting(8)];
    await ask(sentCheck.id, "sent", { sent: 8 }, "check");
    await ask(queued.id, "pending", {}, "check");
    expect(await outbox.autoCloseTickets(new Date())).toBe(1);
    expect((await row(sentCheck.number)).status).toBe("resolved");
    expect((await row(queued.number)).status).toBe("waiting");
  });

  it.each(["pending", "sending", "failed", "skipped"])("pergunta %s não encerra", async (status) => {
    const t = await waiting(8);
    await ask(t.id, status, { sent: 8 });
    expect(await outbox.autoCloseTickets(new Date())).toBe(0);
    expect((await row(t.number)).status).toBe("waiting");
  });

  it("com salão, pergunta que falhou mas foi lida no app encerra", async () => {
    const [{ id: tid }] = await db`insert into tenants (name) values ('Salão Leu') returning id`;
    tenants.push(tid);
    const [read, unread] = [await waiting(8), await waiting(8)];
    await db`update support_tickets set tenant_id = ${tid} where id in ${db([read.id, unread.id])}`;
    await ask(read.id, "failed", { read: true });
    await ask(unread.id, "failed");
    expect(await outbox.autoCloseTickets(new Date())).toBe(1);
    expect((await row(read.number)).status).toBe("resolved");
    expect((await row(unread.number)).status).toBe("waiting");
  });

  it("pergunta reenviada no 6º dia: não encerra no 8º, encerra depois do 13º", async () => {
    const t = await waiting(8);
    await ask(t.id, "sent", { sent: 2 });
    expect(await outbox.autoCloseTickets(new Date())).toBe(0);
    expect(await outbox.autoCloseTickets(new Date(Date.now() + 5.5 * 86_400_000))).toBe(1);
  });

  it("pedir informação de novo recomeça os 7 dias", async () => {
    const t = await waiting(8);
    await send(t.number, "ask", "E agora?");
    expect(await outbox.autoCloseTickets(new Date())).toBe(0);
    expect((await row(t.number)).status).toBe("waiting");
  });

  /** Chamado respondido no sistema em "Esperando você" há `hours` horas. */
  async function asked(hours: number, over: { inApp?: boolean; closed?: boolean } = {}) {
    const t = await inSystem(over);
    await db`update support_tickets set status = 'waiting', waiting_since = null,
      status_changed_at = now() - make_interval(hours => ${hours}::int) where id = ${t.id}`;
    return t;
  }
  const nudged = async (now = new Date()) => (await nudge.nudgeTickets(now)).map((t) => t.number);
  const inHours = (h: number) => new Date(Date.now() + h * 3_600_000);

  it("lembrete: um só, depois de 24 h; uma pergunta nova ganha outro", async () => {
    const early = await asked(23);
    const due = await asked(25);
    const changedAt = (await row(due.number)).status_changed_at;
    const { tenant_id } = await row(due.number);

    expect(await nudge.nudgeTickets(new Date())).toEqual([{ number: due.number, tenantId: tenant_id, openedBy: null }]);
    expect(await nudged()).toEqual([]);
    expect(await messages(early.number)).toEqual([]);
    expect((await messages(due.number)).map((m) => [m.author, m.wa_kind, m.wa_status, m.body])).toEqual([
      ["system", "nudge", "pending", NUDGE_BODY],
    ]);
    expect((await row(due.number)).status_changed_at).toEqual(changedAt);

    await send(due.number, "ask", "E agora?");
    // `early` já passou das 24 h neste futuro
    expect(await nudged(inHours(25))).toEqual(expect.arrayContaining([due.number, early.number]));
    expect((await messages(due.number)).filter((m) => m.wa_kind === "nudge")).toHaveLength(2);
  });

  it("lembrete de chamado sem telefone fica só no sistema", async () => {
    const t = await asked(25);
    await db`update support_tickets set phone = null where id = ${t.id}`;
    expect(await nudged()).toEqual([t.number]);
    expect((await messages(t.number))[0]!.wa_status).toBe("none");
  });

  it.each([{ inApp: false }, { closed: true }])("sem acesso ao sistema (%o): sem lembrete", async (over) => {
    const t = await asked(25, over);
    expect(await nudged()).toEqual([]);
    expect(await messages(t.number)).toEqual([]);
  });

  it("lembrete na fila sai com o link enquanto o chamado espera", async () => {
    const t = await asked(25);
    await nudge.nudgeTickets(new Date());
    await outbox.runTicketOutbox(deps());
    expect(sent).toEqual([[t.phone, noticeText("nudge", t.number)]]);
  });

  it.each(["respondeu no sistema", "respondeu e a equipe perguntou de novo"])(
    "lembrete ainda na fila de quem %s: não sai",
    async (what) => {
      const t = await asked(25);
      await nudge.nudgeTickets(new Date());
      await db`update support_tickets set status = 'open', status_changed_at = now() where id = ${t.id}`;
      if (what.endsWith("de novo")) await send(t.number, "ask", "E agora?");
      await outbox.runTicketOutbox(deps());
      expect(sent.map(([, text]) => text)).not.toContain(noticeText("nudge", t.number));
      expect((await messages(t.number)).find((m) => m.wa_kind === "nudge")!.wa_status).toBe("skipped");
    },
  );

  it.each([
    [true, 1],
    [false, 0],
  ])("in_app %s, com mensagem no WhatsApp há 2 dias: encerra %i", async (inApp, closed) => {
    const t = await asked(8 * 24, { inApp });
    await db`insert into bolha_contacts (phone) values (${t.phone})`;
    await db`insert into bolha_messages (id, phone, role, kind, text, created_at)
      values (${randomUUID()}, ${t.phone}, 'in', 'text', 'oi', now() - interval '2 days')`;
    expect(await outbox.autoCloseTickets(new Date())).toBe(closed);
    expect((await messages(t.number)).map((m) => m.body)).toEqual(closed ? [autoClosedBody(t.number)] : []);
  });

  it("retenção: resolvido com salão some em 365 dias; sem salão, em 90", async () => {
    const [{ id: tid }] = await db`insert into tenants (name) values ('Salão Guarda') returning id`;
    tenants.push(tid);
    const aged = async (days: number, tenantId: string | null) => {
      const t = await ticket(newPhone(), "resolved");
      await db`update support_tickets set tenant_id = ${tenantId},
        resolved_at = now() - make_interval(days => ${days}::int) where id = ${t.id}`;
      return t.number;
    };
    const numbers = [await aged(366, tid), await aged(364, tid), await aged(91, null), await aged(89, null)];
    await retention.runRetention(new Date());
    const left = await db`select number from support_tickets where number in ${db(numbers)} order by number`;
    expect(left.map((r) => Number(r.number))).toEqual([numbers[1], numbers[3]]);
  });
});
