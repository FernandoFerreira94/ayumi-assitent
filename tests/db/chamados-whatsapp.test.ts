// @vitest-environment node
import { randomInt, randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { OpenInput, TicketPort } from "@/features/chamados/whatsapp";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("chamados pelo WhatsApp: telefone, repetição e vínculo (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let port: TicketPort;
  let store: typeof import("@/features/suporte-ia/store");
  let core: typeof import("@/features/chamados/core");
  let client: typeof import("@/db/client");
  const tenants: string[] = [];
  const users: string[] = [];
  const phones: string[] = [];

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    port = (await import("@/features/chamados/whatsapp")).dbTicketPort();
    store = await import("@/features/suporte-ia/store");
    core = await import("@/features/chamados/core");
    client = await import("@/db/client");
  });
  afterAll(async () => {
    await db`delete from support_tickets where phone in ${db(phones)}`;
    await db`delete from bolha_contacts where phone in ${db(phones)}`;
    await db`delete from tenants where id in ${db(tenants)}`;
    await db`delete from "user" where id in ${db(users)}`;
    await db.end();
  });

  /** Telefone novo por teste: os limites e a trava são por telefone. */
  function newPhone(): string {
    const phone = `+55129${randomInt(10_000_000, 99_999_999)}`;
    phones.push(phone);
    return phone;
  }
  const msg = (text = "mensagem") => ({ text, externalId: `wa-${randomUUID()}` });
  const input = (phone: string, over: Partial<OpenInput> = {}): OpenInput => ({
    phone,
    tenantId: null,
    reason: "bug",
    title: "Lembrete não sai",
    summary: "",
    hinted: null,
    ...msg("não saiu o lembrete"),
    ...over,
  });
  const open = (phone: string, over: Partial<OpenInput> = {}) => port.open(input(phone, over), new Date());

  const ticket = async (n: number) => (await db`select * from support_tickets where number = ${n}`)[0]!;
  const messages = (n: number) => db`
    select m.* from support_ticket_messages m join support_tickets t on t.id = m.ticket_id
    where t.number = ${n} order by m.created_at, m.id`;
  const total = async (phone: string) =>
    (await db`select count(*)::int as n from support_tickets where phone = ${phone}`)[0]!.n as number;
  const resolve = (n: number, days = 0) =>
    db`update support_tickets set status = 'resolved', waiting_since = null,
       resolved_at = now() - make_interval(days => ${days}::int) where number = ${n}`;

  async function salon() {
    const [{ id }] = await db`insert into tenants (name) values ('Salão WhatsApp') returning id`;
    tenants.push(id);
    return id as string;
  }
  async function member(tenantId: string, phone: string) {
    const userId = `cham-wa-${randomUUID()}`;
    users.push(userId);
    await db`insert into "user" (id, name, email) values (${userId}, 'x', ${userId + "@t.test"})`;
    await db`insert into memberships (user_id, tenant_id, role, phone_e164) values (${userId}, ${tenantId}, 'professional', ${phone})`;
    return userId;
  }

  /** Profissional cadastrada sem login: não entra no sistema, segue atendida pelo WhatsApp. */
  async function professional(tenantId: string, phone: string) {
    await db`insert into professionals (tenant_id, display_name, phone_e164) values (${tenantId}, 'x', ${phone})`;
  }

  it("junta a conversa recente na primeira mensagem e abre com o login do telefone", async () => {
    const phone = newPhone();
    const tid = await salon();
    const userId = await member(tid, phone);
    await db`insert into bolha_contacts (phone) values (${phone})`;
    for (const [i, [text, minutes]] of ([["ontem", 60], ["não saiu o lembrete", 2], ["na agenda", 1]] as const).entries()) {
      await db`insert into bolha_messages (id, phone, role, kind, text, created_at)
        values (${`${phone}-${i}`}, ${phone}, 'in', 'text', ${text}, now() - make_interval(mins => ${minutes}::int))`;
    }
    const r = await open(phone, { tenantId: tid, title: "  ", summary: "s".repeat(400), text: "na agenda" });
    expect(r).toMatchObject({ title: "Problema no app", joined: false });
    expect(await ticket(r.number)).toMatchObject({ opened_by: userId, source: "whatsapp", status: "open", summary: "s".repeat(300) });
    expect((await messages(r.number)).map((m) => [m.body, m.wa_status])).toEqual([["não saiu o lembrete\nna agenda", "none"]]);
  });

  it("profissional com login abre pelo WhatsApp e acha o chamado no sistema", async () => {
    const phone = newPhone();
    const tid = await salon();
    const userId = await member(tid, phone);
    const { number } = await open(phone, { tenantId: tid });
    expect(await ticket(number)).toMatchObject({ opened_by: userId, in_app: true });
    const seen = await client.withTenant(tid, (tx) => core.getTicket(tx, { userId, role: "professional" }, number));
    expect(seen?.number).toBe(number);
    expect((await port.forPhone(phone, new Date()))[0]).toMatchObject({ number, inApp: true });
  });

  it("sem salão ou sem acesso, o chamado fica fora do sistema", async () => {
    const [semSalao, desconhecido] = [newPhone(), newPhone()];
    await open(semSalao);
    await open(desconhecido, { tenantId: await salon() });
    for (const phone of [semSalao, desconhecido])
      expect((await port.forPhone(phone, new Date()))[0]).toMatchObject({ inApp: false });
  });

  it("chamado aberto pelo app vem sem o título; salão encerrado sai do sistema", async () => {
    const phone = newPhone();
    const tid = await salon();
    const userId = await member(tid, phone);
    const opened = await client.withTenant(tid, (tx) =>
      core.openTicket(tx, { userId, role: "professional" }, { tenantId: tid, phone }, "Cobrança em dobro"),
    );
    expect(opened.status).toBe("opened");
    expect((await port.forPhone(phone, new Date()))[0]).toMatchObject({ title: "Chamado aberto pelo sistema", inApp: true });
    await db`update tenants set closed_at = now() where id = ${tid}`;
    expect((await port.forPhone(phone, new Date()))[0]).toMatchObject({ inApp: false });
  });

  it("webhook repetido num chamado do app também não devolve o título", async () => {
    const phone = newPhone();
    const tid = await salon();
    const userId = await member(tid, phone);
    const opened = await client.withTenant(tid, (tx) =>
      core.openTicket(tx, { userId, role: "professional" }, { tenantId: tid, phone }, "Cobrança em dobro"),
    );
    if (opened.status !== "opened") throw new Error("chamado não abriu");
    const externalId = `wa-${randomUUID()}`;
    await db`update support_ticket_messages set external_id = ${externalId}
      where author = 'customer' and ticket_id = (select id from support_tickets where number = ${opened.number})`;
    expect(await open(phone, { tenantId: tid, externalId })).toMatchObject({
      number: opened.number,
      title: "Chamado aberto pelo sistema",
    });
  });

  it("no sistema, nada que chega pelo WhatsApp é gravado", async () => {
    const phone = newPhone();
    const tid = await salon();
    await member(tid, phone);
    const first = await open(phone, { tenantId: tid });
    expect(first).toMatchObject({ joined: false, inApp: true });
    await db`update support_tickets set status = 'waiting', waiting_since = null where number = ${first.number}`;
    const snapshot = async () => {
      const { status, waiting_since, confirmed_at } = await ticket(first.number);
      return { status, waiting_since, confirmed_at, messages: (await messages(first.number)).length };
    };
    const before = await snapshot();
    expect(await open(phone, { tenantId: tid })).toMatchObject({ number: first.number, joined: true, inApp: true });
    for (const action of ["responder", "confirmar", "reabrir"] as const)
      expect(await port.update(phone, first.number, action, msg("deu certo"), new Date())).toBe("so_no_sistema");
    expect(await port.answerWaiting(phone, msg("deu certo"), new Date())).toEqual({ number: first.number, confirmed: false, inApp: true });
    expect(await snapshot()).toEqual(before);
  });

  it("profissional sem login continua gravando pelo WhatsApp", async () => {
    const phone = newPhone();
    const tid = await salon();
    await professional(tid, phone);
    const first = await open(phone, { tenantId: tid });
    expect(first).toMatchObject({ inApp: false });
    expect(await open(phone, { tenantId: tid })).toMatchObject({ number: first.number, joined: true, inApp: false });
    expect(await port.update(phone, first.number, "responder", msg(), new Date())).toBe("ok");
    expect(await messages(first.number)).toHaveLength(3);
  });

  it("o mesmo webhook duas vezes, inclusive em paralelo, dá um chamado e uma mensagem", async () => {
    const phone = newPhone();
    const same = input(phone);
    const [a, b] = await Promise.all([port.open(same, new Date()), port.open(same, new Date())]);
    const c = await port.open(same, new Date());
    expect([b, c]).toEqual([a, a]);
    expect(await total(phone)).toBe(1);
    expect(await messages(a.number)).toHaveLength(1);
  });

  it("duas aberturas do mesmo motivo em paralelo viram um chamado", async () => {
    const phone = newPhone();
    const [a, b] = await Promise.all([open(phone), open(phone)]);
    expect(a.number).toBe(b.number);
    expect([a.joined, b.joined].sort()).toEqual([false, true]);
    expect(await total(phone)).toBe(1);
  });

  it("quem atende em dois salões não mistura: o assunto de um não entra no chamado do outro", async () => {
    const phone = newPhone();
    const [casaA, casaB] = [await salon(), await salon()];
    const a = await open(phone, { tenantId: casaA });
    const b = await open(phone, { tenantId: casaB, hinted: a.number });
    expect(b).toMatchObject({ joined: false });
    expect(b.number).not.toBe(a.number);
    expect(await messages(a.number)).toHaveLength(1);
    expect((await messages(b.number)).every((m) => m.tenant_id === casaB)).toBe(true);
    // No mesmo salão, o mesmo assunto continua entrando
    expect(await open(phone, { tenantId: casaA })).toMatchObject({ number: a.number, joined: true });
  });

  it("dois salões e nenhum escolhido: só entra em chamado sem salão, salvo número informado", async () => {
    const phone = newPhone();
    const casa = await salon();
    const a = await open(phone, { tenantId: casa });
    const b = await open(phone, { severalSalons: true });
    expect(b).toMatchObject({ joined: false });
    expect(b.number).not.toBe(a.number);
    expect(await messages(a.number)).toHaveLength(1);
    expect(await open(phone, { severalSalons: true })).toMatchObject({ number: b.number, joined: true });
    expect(await open(phone, { severalSalons: true, hinted: a.number })).toMatchObject({ number: a.number, joined: true });
  });

  /** Encerrado por falta de resposta há `days` dias, como o worker grava (mensagem e `resolved_at` na mesma hora). */
  async function autoClosed(n: number, days = 1) {
    await resolve(n, days);
    await db`insert into support_ticket_messages (ticket_id, author, body, wa_kind, created_at)
      select id, 'system', 'Encerrei', 'auto_close', resolved_at from support_tickets where number = ${n}`;
  }

  it("resposta depois do encerramento automático reabre; resolvido pela equipe, confirmado ou antigo não", async () => {
    const phone = newPhone();
    const { number } = await open(phone);
    await resolve(number);
    expect(await port.answerWaiting(phone, msg(), new Date())).toBeNull();

    await autoClosed(number);
    await db`update support_tickets set confirmed_at = now() where number = ${number}`;
    expect(await port.answerWaiting(phone, msg(), new Date())).toBeNull();

    await db`update support_tickets set confirmed_at = null where number = ${number}`;
    expect(await port.answerWaiting(phone, msg("é na agenda"), new Date())).toEqual({ number, confirmed: false, inApp: false });
    expect(await ticket(number)).toMatchObject({ status: "open", resolved_at: null });

    const old = newPhone();
    const stale = await open(old);
    await autoClosed(stale.number, 8);
    expect(await port.answerWaiting(old, msg(), new Date())).toBeNull();
  });

  it("depois do update, o id derivado abre o segundo assunto, sem duplicar", async () => {
    const phone = newPhone();
    const first = await open(phone);
    await resolve(first.number);
    const m = msg("deu certo! mas fui cobrada duas vezes");
    expect(await port.update(phone, first.number, "confirmar", m, new Date())).toBe("ok");
    const second = input(phone, { reason: "dinheiro", hinted: first.number, text: m.text, externalId: `${m.externalId}:handoff` });
    const a = await port.open(second, new Date());
    expect(a).toMatchObject({ joined: false });
    expect(a.number).not.toBe(first.number);
    expect(await port.open(second, new Date())).toEqual(a);
    expect(await total(phone)).toBe(2);
    expect(await messages(a.number)).toHaveLength(1);
  });

  it("o handoff que cai no chamado já atualizado não repete a mensagem", async () => {
    const phone = newPhone();
    const first = await open(phone);
    const m = msg("continua sem sair");
    expect(await port.update(phone, first.number, "responder", m, new Date())).toBe("ok");
    const second = input(phone, { text: m.text, externalId: `${m.externalId}:handoff`, storedAs: m.externalId });
    for (let i = 0; i < 2; i++) expect(await port.open(second, new Date())).toMatchObject({ number: first.number, joined: true });
    expect(await messages(first.number)).toHaveLength(2);
    // Outro chamado como destino recebe a mensagem
    const other = await port.open({ ...second, reason: "dinheiro" }, new Date());
    expect(other).toMatchObject({ joined: false });
    expect(await messages(other.number)).toHaveLength(1);
  });

  it("no limite do dia, não reabre o chamado que a pessoa confirmou", async () => {
    const phone = newPhone();
    let last = 0;
    for (let i = 0; i < 5; i++) {
      last = (await open(phone)).number;
      await resolve(last);
    }
    await db`update support_tickets set confirmed_at = now() where phone = ${phone}`;
    const next = await open(phone, { reason: "dinheiro" });
    expect(next).toMatchObject({ joined: false });
    expect(next.number).not.toBe(last);
  });

  it("com 3 abertos, o próximo assunto entra em vez de abrir o quarto", async () => {
    const phone = newPhone();
    for (const reason of ["bug", "dinheiro", "cancelamento"] as const) expect((await open(phone, { reason })).joined).toBe(false);
    expect((await open(phone, { reason: "reclamacao" })).joined).toBe(true);
    expect(await total(phone)).toBe(3);
  });

  it("o texto do chamado não repete o do anterior nem leva o código do e-mail", async () => {
    const phone = newPhone();
    const say = async (text: string, minutes: number) =>
      db`insert into bolha_messages (id, phone, role, kind, text, created_at)
         values (${randomUUID()}, ${phone}, 'in', 'text', ${text}, now() - make_interval(mins => ${minutes}::int))`;
    await db`insert into bolha_contacts (phone) values (${phone})`;
    await say("assunto antigo", 9);
    const first = await open(phone);
    await db`update support_tickets set created_at = now() - interval '5 minutes' where number = ${first.number}`;
    await say("123456", 3);
    await say("cobrou duas vezes", 2);
    const second = await open(phone, { reason: "dinheiro", text: "cobrou duas vezes" });
    expect((await messages(second.number)).map((m) => m.body)).toEqual(["cobrou duas vezes"]);
  });

  it("não entra num resolvido, mesmo sugerido", async () => {
    const phone = newPhone();
    const first = await open(phone);
    await resolve(first.number);
    const second = await open(phone, { hinted: first.number });
    expect(second).toMatchObject({ joined: false });
    expect(second.number).not.toBe(first.number);
  });

  it("depois de 5 novos no dia, entra no mais recente e reabre se preciso", async () => {
    const phone = newPhone();
    const numbers: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await open(phone);
      await resolve(r.number);
      numbers.push(r.number);
    }
    expect(await open(phone)).toMatchObject({ number: numbers[4], joined: true });
    expect((await ticket(numbers[4]!)).status).toBe("open");
    expect(await total(phone)).toBe(5);
  });

  it("chamado de outra pessoa é igual a chamado que não existe", async () => {
    const [mine, other] = [newPhone(), newPhone()];
    const { number } = await open(mine);
    await resolve(number);
    for (const action of ["responder", "confirmar", "reabrir"] as const) {
      expect(await port.update(other, number, action, msg(), new Date())).toBe("nao_encontrado");
      expect(await port.update(other, 999_999_999, action, msg(), new Date())).toBe("nao_encontrado");
    }
    expect(await messages(number)).toHaveLength(1);
    expect((await ticket(number)).status).toBe("resolved");
  });

  it("confirma só resolvido; responder num resolvido reabre; repetir não muda nada", async () => {
    const phone = newPhone();
    const { number } = await open(phone);
    expect(await port.update(phone, number, "confirmar", msg(), new Date())).toBe("nao_permitido");
    expect(await port.update(phone, number, "reabrir", msg(), new Date())).toBe("nao_permitido");

    await resolve(number);
    const ok = msg("deu certo");
    for (let i = 0; i < 2; i++) expect(await port.update(phone, number, "confirmar", ok, new Date())).toBe("ok");
    expect((await ticket(number)).confirmed_at).not.toBeNull();

    const again = msg("voltou");
    for (let i = 0; i < 2; i++) expect(await port.update(phone, number, "responder", again, new Date())).toBe("ok");
    expect(await ticket(number)).toMatchObject({ status: "open", resolved_at: null, confirmed_at: null });
    expect((await messages(number)).map((m) => m.body)).toEqual(["não saiu o lembrete", "deu certo", "voltou"]);

    await resolve(number, 8);
    expect(await port.update(phone, number, "reabrir", msg(), new Date())).toBe("nao_permitido");
    expect(await port.forPhone(phone, new Date())).toEqual([]);
  });

  it("resposta sem a IA entra no que foi perguntado por último, uma vez; sem pergunta, nada é gravado", async () => {
    const phone = newPhone();
    const a = await open(phone);
    const b = await open(phone, { reason: "dinheiro" });
    expect(await port.answerWaiting(phone, msg(), new Date())).toBeNull();
    expect(await messages(a.number)).toHaveLength(1);

    for (const [n, minutes] of [[a.number, 1], [b.number, 5]] as const) {
      await db`update support_tickets set status = 'waiting', waiting_since = null where number = ${n}`;
      await db`insert into support_ticket_messages (ticket_id, author, body, wa_kind, created_at)
        select id, 'team', 'qual tela?', 'ask', now() - make_interval(mins => ${minutes}::int)
        from support_tickets where number = ${n}`;
    }
    const answer = msg("a agenda");
    for (let i = 0; i < 2; i++) expect(await port.answerWaiting(phone, answer, new Date())).toEqual({ number: a.number, confirmed: false, inApp: false });
    expect((await ticket(a.number)).status).toBe("open");
    expect((await ticket(b.number)).status).toBe("waiting");
    expect((await messages(a.number)).filter((m) => m.body === "a agenda")).toHaveLength(1);
  });

  /** Chamado esperando o "Deu certo por aí?". */
  async function checking(phone: string, waStatus = "none") {
    const { number } = await open(phone);
    await db`update support_tickets set status = 'waiting', waiting_since = null where number = ${number}`;
    await db`insert into support_ticket_messages (ticket_id, author, body, wa_kind, wa_status, created_at)
      select id, 'team', 'Reconecte.', 'check', ${waStatus}, now() - interval '1 minute'
      from support_tickets where number = ${number}`;
    return number;
  }

  it("num check, o sim encerra e confirma, uma vez só", async () => {
    const phone = newPhone();
    const number = await checking(phone);
    const answer = msg("Deu certo!");
    for (let i = 0; i < 2; i++) {
      expect(await port.answerWaiting(phone, answer, new Date())).toEqual({ number, confirmed: true, inApp: false });
    }
    const row = await ticket(number);
    expect(row).toMatchObject({ status: "resolved", waiting_since: null });
    expect(row.resolved_at).not.toBeNull();
    expect(row.confirmed_at).not.toBeNull();
    expect((await messages(number)).filter((m) => m.body === "Deu certo!")).toHaveLength(1);
  });

  it.each(["pending", "sending", "failed", "skipped"])("check %s: o sim não encerra", async (waStatus) => {
    const phone = newPhone();
    const number = await checking(phone, waStatus);
    expect(await port.update(phone, number, "confirmar", msg("sim"), new Date())).toBe("nao_permitido");
    expect(await port.answerWaiting(phone, msg("sim"), new Date())).toEqual({ number, confirmed: false, inApp: false });
    expect(await ticket(number)).toMatchObject({ status: "open", resolved_at: null, confirmed_at: null });
  });

  it("check que saiu pelo WhatsApp: o sim encerra", async () => {
    const phone = newPhone();
    const number = await checking(phone, "sent");
    expect(await port.answerWaiting(phone, msg("sim"), new Date())).toEqual({ number, confirmed: true, inApp: false });
  });

  it("num check, outra resposta volta para Aberto", async () => {
    const phone = newPhone();
    const number = await checking(phone);
    expect(await port.answerWaiting(phone, msg("não deu certo"), new Date())).toEqual({ number, confirmed: false, inApp: false });
    expect(await ticket(number)).toMatchObject({ status: "open", resolved_at: null, confirmed_at: null });
  });

  it("confirmar pelo agente vale num check, mas nunca com 'sim, mas'", async () => {
    const phone = newPhone();
    const number = await checking(phone);
    const update = (text: string) => port.update(phone, number, "confirmar", msg(text), new Date());
    expect(await update("Sim, mas agora não aparece o nome")).toBe("nao_permitido");
    expect((await ticket(number)).status).toBe("waiting");
    expect(await update("deu certo")).toBe("ok");
    expect(await ticket(number)).toMatchObject({ status: "resolved", waiting_since: null });
    expect((await ticket(number)).confirmed_at).not.toBeNull();
  });

  it("com o número da pergunta, grava só naquele chamado, mesmo havendo pergunta mais nova em outro", async () => {
    const phone = newPhone();
    const a = await open(phone);
    const b = await open(phone, { reason: "dinheiro" });
    for (const [n, minutes] of [[a.number, 5], [b.number, 1]] as const) {
      await db`update support_tickets set status = 'waiting', waiting_since = null where number = ${n}`;
      await db`insert into support_ticket_messages (ticket_id, author, body, wa_kind, created_at)
        select id, 'team', 'qual tela?', 'ask', now() - make_interval(mins => ${minutes}::int)
        from support_tickets where number = ${n}`;
    }
    expect(await port.answerWaiting(phone, msg("a agenda"), new Date(), a.number)).toEqual({ number: a.number, confirmed: false, inApp: false });
    expect((await ticket(a.number)).status).toBe("open");
    expect((await ticket(b.number)).status).toBe("waiting");
    // Já não espera resposta: nada é gravado, nem em outro
    expect(await port.answerWaiting(phone, msg(), new Date(), a.number)).toBeNull();
    expect(await messages(b.number)).toHaveLength(2);
  });

  it("o dono pelo celular só entra quando há um único não resolvido", async () => {
    const phone = newPhone();
    const a = await open(phone);
    const b = await open(phone, { reason: "dinheiro" });
    await port.ownerSpoke(phone, msg("vendo aqui"), new Date());
    expect(await messages(a.number)).toHaveLength(1);
    expect(await messages(b.number)).toHaveLength(1);

    await resolve(b.number);
    const said = msg("  ");
    await port.ownerSpoke(phone, said, new Date());
    await port.ownerSpoke(phone, said, new Date());
    expect(await ticket(a.number)).toMatchObject({ status: "in_progress", waiting_since: null });
    const rows = await messages(a.number);
    expect(rows.map((m) => [m.author, m.wa_kind])).toEqual([["customer", null], ["team", null]]);
    expect(rows[1]!.body).toBe("[mandou uma foto, áudio ou arquivo]");
  });

  it("as duas formas do número são a mesma pessoa", async () => {
    const phone = newPhone();
    const local = phone.slice(3, 5);
    const rest = phone.slice(6);
    const { number } = await open(phone);
    const oldForm = `55${local}${rest}`;
    expect((await port.forPhone(`+55 ${local} 9${rest}`, new Date())).map((t) => t.number)).toEqual([number]);
    expect((await port.forPhone(oldForm, new Date())).map((t) => t.number)).toEqual([number]);
    expect(await port.update(oldForm, number, "responder", msg(), new Date())).toBe("ok");
  });

  it("escolher o salão ou confirmar o e-mail leva os abertos, com as mensagens, e não os resolvidos", async () => {
    for (const link of ["setContactTenant", "linkContactByEmail"] as const) {
      const phone = newPhone();
      const tid = await salon();
      const userId = await member(tid, phone);
      await db`insert into bolha_contacts (phone) values (${phone})`;
      const done = await open(phone, { reason: "dinheiro" });
      await resolve(done.number);
      const current = await open(phone);
      await store[link](phone, tid);
      expect(await ticket(current.number)).toMatchObject({ tenant_id: tid, opened_by: userId, in_app: true });
      expect((await messages(current.number)).map((m) => m.tenant_id)).toEqual([tid]);
      expect((await ticket(done.number)).tenant_id).toBeNull();
      expect((await messages(done.number)).map((m) => m.tenant_id)).toEqual([null]);
    }
  });
});
