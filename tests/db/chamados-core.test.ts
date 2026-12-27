// @vitest-environment node
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Viewer } from "@/features/chamados/core";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("chamados no app: recorte por papel, limites e reabertura (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let core: typeof import("@/features/chamados/core");
  let client: typeof import("@/db/client");
  let admin: typeof import("@/features/chamados/admin-write");
  const tenants: string[] = [];
  const users: string[] = [];

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    core = await import("@/features/chamados/core");
    client = await import("@/db/client");
    admin = await import("@/features/chamados/admin-write");
  });
  afterAll(async () => {
    await db`delete from tenants where id in ${db(tenants)}`;
    await db`delete from "user" where id in ${db(users)}`;
    await db.end();
  });

  /** Salão novo com os quatro papéis: os limites são por salão, então cada teste usa o seu. */
  async function salon() {
    const [{ id: tid }] = await db`insert into tenants (name) values ('Salão Chamados') returning id`;
    tenants.push(tid);
    const member = async (role: Viewer["role"], phone: string | null = null): Promise<Viewer> => {
      const userId = `cham-core-${randomUUID()}`;
      users.push(userId);
      await db`insert into "user" (id, name, email) values (${userId}, ${role}, ${userId + "@t.test"})`;
      await db`insert into memberships (user_id, tenant_id, role, phone_e164) values (${userId}, ${tid}, ${role}, ${phone})`;
      return { userId, role };
    };
    const run = <T>(fn: (tx: Parameters<Parameters<typeof client.withTenant>[1]>[0]) => Promise<T>) =>
      client.withTenant(tid, fn);
    const open = async (v: Viewer, body = "O lembrete não saiu") => {
      const phone = await core.loginPhone(v.userId, tid);
      const r = await run((tx) => core.openTicket(tx, v, { tenantId: tid, phone }, body));
      if (r.status !== "opened") throw new Error("limite inesperado");
      return r.number;
    };
    const write = (v: Viewer, n: number, body: string) => run((tx) => core.writeToTicket(tx, v, n, body, new Date()));
    return {
      tid: tid as string,
      run,
      open,
      write,
      owner: await member("owner", "+5512992180001"),
      manager: await member("admin"),
      reception: await member("reception"),
      pro: await member("professional"),
    };
  }

  const ticketRow = async (n: number) => (await db`select * from support_tickets where number = ${n}`)[0]!;

  it("abre com o telefone do login, o título do texto e o aviso de recebido, sem contar como novidade", async () => {
    const s = await salon();
    const n = await s.open(s.owner, "Lembrete não sai\ndesde ontem");
    expect(n).toBeGreaterThanOrEqual(1001);
    expect(await ticketRow(n)).toMatchObject({
      phone: "+5512992180001",
      phone_key: "1292180001",
      opened_by: s.owner.userId,
      source: "app",
      status: "open",
      title: "Lembrete não sai",
      in_app: true,
    });
    const t = await s.run((tx) => core.getTicket(tx, s.owner, n));
    expect(t!.messages.map((m) => m.author)).toEqual(["customer", "system"]);
    expect(t!.messages[1]!.body).toContain(`Recebemos o chamado #${n}`);
    expect(await s.run((tx) => core.unreadTickets(tx, s.owner))).toEqual({ count: 0, latest: null });
    const sem = await s.open(s.manager);
    expect(await ticketRow(sem)).toMatchObject({ phone: null, phone_key: null });
  });

  it("telefone do login: o do vínculo, o do cadastro e, só para a dona, o comercial", async () => {
    const s = await salon();
    const comercial = "+5512992180009";
    await db`update tenants set business_phone = ${comercial} where id = ${s.tid}`;
    const card = async (v: Viewer, phone: string) => {
      const [p] = await db`insert into professionals (tenant_id, display_name, phone_e164)
        values (${s.tid}, 'x', ${phone}) returning id`;
      await db`update memberships set professional_id = ${p!.id} where user_id = ${v.userId}`;
    };
    const phoneOf = (v: Viewer) => core.loginPhone(v.userId, s.tid);

    expect(await phoneOf(s.manager)).toBeNull();
    await card(s.manager, "+5512992180002");
    expect(await phoneOf(s.manager)).toBe("+5512992180002");

    await card(s.owner, "+5512992180003");
    expect(await phoneOf(s.owner)).toBe("+5512992180001");
    await db`update memberships set phone_e164 = null where user_id = ${s.owner.userId}`;
    expect(await phoneOf(s.owner)).toBe("+5512992180003");
    await db`update memberships set professional_id = null where user_id = ${s.owner.userId}`;
    expect(await phoneOf(s.owner)).toBe(comercial);
  });

  it("gerente, recepção e profissional não veem nem mexem no chamado da dona; a dona vê os da equipe", async () => {
    const s = await salon();
    const hers = await s.open(s.owner, "Cobrança em dobro");
    await db`insert into support_ticket_messages (ticket_id, tenant_id, author, body)
      select id, tenant_id, 'team', 'resposta' from support_tickets where number = ${hers}`;
    for (const v of [s.manager, s.reception, s.pro]) {
      expect(await s.run((tx) => core.listTickets(tx, v))).toEqual([]);
      expect(await s.run((tx) => core.getTicket(tx, v, hers))).toBeNull();
      expect(await s.run((tx) => core.unreadTickets(tx, v))).toEqual({ count: 0, latest: null });
      expect(await s.write(v, hers, "intrometida")).toBe("not_found");
      await s.run((tx) => core.markTicketRead(tx, v, hers));
      expect(await s.run((tx) => core.confirmTicket(tx, v, hers))).toBe(false);
    }
    expect(await s.run((tx) => core.unreadTickets(tx, s.owner))).toEqual({ count: 1, latest: hers });
    await s.run((tx) => core.markTicketRead(tx, s.owner, hers));
    expect(await s.run((tx) => core.unreadTickets(tx, s.owner))).toEqual({ count: 0, latest: null });

    const theirs = await s.open(s.pro, "Minha agenda");
    expect((await s.run((tx) => core.listTickets(tx, s.pro))).map((t) => t.number)).toEqual([theirs]);
    expect((await s.run((tx) => core.listTickets(tx, s.owner))).map((t) => t.number)).toEqual([theirs, hers]);
    expect(await s.run((tx) => core.getTicket(tx, s.manager, theirs))).toBeNull();
  });

  it("novidade ignorando o chamado do alerta: sobra a do outro, mesmo mais antiga", async () => {
    const s = await salon();
    const older = await s.open(s.owner, "Agenda");
    const newer = await s.open(s.owner, "Cobrança");
    for (const [n, ago] of [[older, "1 hour"], [newer, "0 hour"]] as const) {
      await db`insert into support_ticket_messages (ticket_id, tenant_id, author, body, created_at)
        select id, tenant_id, 'team', 'resposta', now() - ${ago}::interval from support_tickets where number = ${n}`;
    }
    expect((await s.run((tx) => core.unreadTickets(tx, s.owner))).latest).toBe(newer);
    expect(await s.run((tx) => core.unreadTickets(tx, s.owner, newer))).toEqual({ count: 1, latest: older });
  });

  it("o 6º chamado do dia no salão é recusado", async () => {
    const s = await salon();
    for (let i = 0; i < 5; i++) await s.open(i % 2 ? s.owner : s.pro);
    expect(await s.run((tx) => core.openTicket(tx, s.manager, { tenantId: s.tid, phone: null }, "mais um"))).toEqual({ status: "limit" });
  });

  it("a 11ª mensagem na hora é recusada", async () => {
    const s = await salon();
    const n = await s.open(s.owner);
    for (let i = 0; i < 9; i++) expect(await s.write(s.owner, n, `m${i}`)).toBe("sent");
    expect(await s.write(s.owner, n, "mais uma")).toBe("rate_limited");
  });

  it("resposta em Esperando você volta a Aberto e só a primeira avisa o dono", async () => {
    const s = await salon();
    const n = await s.open(s.owner);
    await db`update support_tickets set status = 'waiting', waiting_since = null where number = ${n}`;
    const reply = (body: string) => s.run((tx) => core.replyToTicket(tx, s.owner, n, body, new Date()));
    expect(await reply("aqui vai")).toEqual({ result: "sent", notifyOwner: true });
    const first = await ticketRow(n);
    expect(first.status).toBe("open");
    expect(await reply("e mais isso")).toEqual({ result: "sent", notifyOwner: false });
    expect((await ticketRow(n)).waiting_since).toEqual(first.waiting_since);
  });

  it("resolvido há 6 dias reabre; há 8 dias fica fechado", async () => {
    const s = await salon();
    const resolve = (n: number, days: number) =>
      db`update support_tickets set status = 'resolved', waiting_since = null,
         resolved_at = now() - make_interval(days => ${days}::int) where number = ${n}`;
    const recent = await s.open(s.owner);
    await resolve(recent, 6);
    await db`update support_tickets set confirmed_at = null where number = ${recent}`;
    expect(await s.write(s.owner, recent, "ainda não deu")).toBe("reopened");
    expect(await ticketRow(recent)).toMatchObject({ status: "open", resolved_at: null, confirmed_at: null });

    const old = await s.open(s.owner);
    await resolve(old, 8);
    expect(await s.write(s.owner, old, "voltou")).toBe("closed");
    expect((await ticketRow(old)).status).toBe("resolved");

    expect(await s.run((tx) => core.confirmTicket(tx, s.owner, old))).toBe(true);
    expect(await s.run((tx) => core.confirmTicket(tx, s.owner, old))).toBe(false);
    expect((await ticketRow(old)).confirmed_at).not.toBeNull();
  });

  /** Chamado em "Esperando você" cuja última mensagem da equipe é do tipo `kind`. */
  async function teamWaiting(number: number, kind: "ask" | "check") {
    await db`update support_tickets set status = 'waiting', waiting_since = null where number = ${number}`;
    await db`insert into support_ticket_messages (ticket_id, tenant_id, author, body, wa_kind)
      select id, tenant_id, 'team', 'Reconecte.', ${kind} from support_tickets where number = ${number}`;
  }

  it("deu certo num chamado em check encerra e confirma; num ask é recusado", async () => {
    const s = await salon();
    const [checked, asked] = [await s.open(s.owner), await s.open(s.owner)];
    await teamWaiting(checked, "check");
    await teamWaiting(asked, "ask");
    expect((await s.run((tx) => core.getTicket(tx, s.owner, checked)))!.checking).toBe(true);
    expect((await s.run((tx) => core.getTicket(tx, s.owner, asked)))!.checking).toBe(false);
    const listed = await s.run((tx) => core.listTickets(tx, s.owner));
    expect(Object.fromEntries(listed.map((t) => [t.number, t.checking]))).toEqual({ [checked]: true, [asked]: false });

    expect(await s.run((tx) => core.confirmTicket(tx, s.owner, asked))).toBe(false);
    expect((await ticketRow(asked)).status).toBe("waiting");
    expect(await s.run((tx) => core.confirmTicket(tx, s.owner, checked))).toBe(true);
    const row = await ticketRow(checked);
    expect(row).toMatchObject({ status: "resolved", waiting_since: null });
    expect(row.resolved_at).not.toBeNull();
    expect(row.confirmed_at).not.toBeNull();
    expect(await s.run((tx) => core.confirmTicket(tx, s.owner, checked))).toBe(false);
  });

  it("profissional não confirma o chamado em check da dona", async () => {
    const s = await salon();
    const hers = await s.open(s.owner);
    await teamWaiting(hers, "check");
    expect(await s.run((tx) => core.confirmTicket(tx, s.pro, hers))).toBe(false);
    expect((await ticketRow(hers)).status).toBe("waiting");
  });

  it("resolver e responder ao mesmo tempo não perde a mensagem", async () => {
    const s = await salon();
    const n = await s.open(s.owner);
    let reply: Promise<unknown> | undefined;
    await db.begin(async (tx) => {
      await tx`select 1 from support_tickets where number = ${n} for update`;
      reply = s.write(s.owner, n, "cheguei junto");
      await new Promise((r) => setTimeout(r, 300));
      await tx`update support_tickets set status = 'resolved', waiting_since = null, resolved_at = now() where number = ${n}`;
    });
    expect(await reply).toBe("reopened");
    expect((await ticketRow(n)).status).toBe("open");
    const t = await s.run((tx) => core.getTicket(tx, s.owner, n));
    expect(t!.messages.map((m) => m.body)).toContain("cheguei junto");
  });

  const team = (s: { owner: Viewer }, n: number, kind: "ask" | "resolve", text: string) =>
    admin.teamWrite(n, kind, s.owner.userId, text, new Date());

  it("espera resposta: aparece para quem abriu, mesmo lido, e some ao responder", async () => {
    const s = await salon();
    const n = await s.open(s.pro, "Agenda travou");
    const waiting = (v: Viewer) => s.run((tx) => core.waitingTicket(tx, v));
    expect(await waiting(s.pro)).toBeNull();
    await team(s, n, "ask", "Qual tela?");
    expect(await waiting(s.pro)).toEqual({ number: n, title: "Agenda travou" });
    await s.run((tx) => core.markTicketRead(tx, s.pro, n));
    expect(await waiting(s.pro)).toEqual({ number: n, title: "Agenda travou" });
    expect(await waiting(s.owner)).toBeNull();
    await s.write(s.pro, n, "A da agenda");
    expect(await waiting(s.pro)).toBeNull();
  });

  it("espera resposta: com dois, vem o perguntado por último; sem autor, só a dona", async () => {
    const s = await salon();
    const [a, b] = [await s.open(s.pro, "Primeiro"), await s.open(s.pro, "Segundo")];
    const waiting = (v: Viewer) => s.run((tx) => core.waitingTicket(tx, v));
    await team(s, a, "ask", "E o primeiro?");
    await team(s, b, "ask", "E o segundo?");
    expect((await waiting(s.pro))!.number).toBe(b);
    await team(s, a, "ask", "Ainda o primeiro?");
    expect((await waiting(s.pro))!.number).toBe(a);

    const [t] = await db`insert into support_tickets (tenant_id, source, title, status)
      values (${s.tid}, 'whatsapp', 'Sem autor', 'waiting') returning number`;
    expect((await waiting(s.owner))!.number).toBe(Number(t!.number));
    expect(await waiting(s.manager)).toBeNull();
    expect((await waiting(s.pro))!.number).toBe(a);
  });

  it("concluído: a última nota sai da conversa; reaberto ou encerrado sozinho, não há nota", async () => {
    const s = await salon();
    const n = await s.open(s.owner);
    const read = () => s.run((tx) => core.getTicket(tx, s.owner, n));
    const bodies = async () => (await read())!.messages.map((m) => m.body);

    await team(s, n, "resolve", "Já voltou");
    expect((await read())!.note).toBe("Já voltou");
    expect(await bodies()).not.toContain("Já voltou");

    await s.write(s.owner, n, "Parou de novo");
    expect((await read())!.note).toBeNull();
    expect(await bodies()).toContain("Já voltou");

    await team(s, n, "ask", "Desde quando?");
    await db`insert into support_ticket_messages (ticket_id, tenant_id, author, body, wa_kind)
      select id, tenant_id, 'system', 'Encerrei o chamado', 'auto_close' from support_tickets where number = ${n}`;
    await db`update support_tickets set status = 'resolved', waiting_since = null, resolved_at = now() where number = ${n}`;
    expect((await read())!.note).toBeNull();
    expect(await bodies()).toContain("Já voltou");
  });
});
