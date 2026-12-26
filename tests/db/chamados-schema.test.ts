// @vitest-environment node
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const MIGRATION = new URL("../../src/db/migrations/0159_support_tickets.sql", import.meta.url);
const SEM_PERMISSAO = { code: "42501" };

d("chamados: tabelas, RLS e conversas antigas (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  const ANA = "cham-ana";
  const DONO = "cham-dono";
  let A = "";
  let B = "";
  let ticketB = "";
  let semSalao = "";

  /** Mesmo caminho do `withTenant`, sem o drizzle, para o erro chegar com o código do Postgres. */
  const asApp = <T>(tenant: string, fn: (tx: postgres.TransactionSql) => Promise<T>) =>
    db.begin(async (tx) => {
      await tx`select set_config('app.tenant_id', ${tenant}, true)`;
      await tx`set local role app_user`;
      return fn(tx);
    });

  const newTicket = async (tenant: string) => {
    const [row] = await asApp(
      tenant,
      (tx) => tx`insert into support_tickets (tenant_id, source, title) values (${tenant}, 'app', 'Dúvida')
                 returning id, number`,
    );
    return { id: row!.id as string, number: Number(row!.number) };
  };

  const write = (tenant: string, ticket: string, author: string, waKind: string | null, waStatus: string) =>
    asApp(
      tenant,
      (tx) => tx`insert into support_ticket_messages (ticket_id, tenant_id, author, body, wa_kind, wa_status)
                 values (${ticket}, ${tenant}, ${author}, 'oi', ${waKind}, ${waStatus}) returning id`,
    );

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    await db`truncate tenants cascade`;
    await db`delete from "user" where id in (${ANA}, ${DONO})`;
    await db`insert into "user" (id, name, email) values
      (${ANA}, 'Ana', 'ana-cham@t.test'), (${DONO}, 'Dono', 'dono-cham@t.test')`;
    [{ id: A }] = await db`insert into tenants (name) values ('Salão A') returning id`;
    [{ id: B }] = await db`insert into tenants (name) values ('Salão B') returning id`;
    [{ id: ticketB }] = await db`insert into support_tickets (tenant_id, source, title)
      values (${B}, 'app', 'Do salão B') returning id`;
    [{ id: semSalao }] = await db`insert into support_tickets (phone, phone_key, source, title)
      values ('+5511900000000', '1100000000', 'whatsapp', 'Sem salão') returning id`;
  });
  afterAll(async () => {
    await db`truncate tenants cascade`;
    await db`delete from "user" where id in (${ANA}, ${DONO})`;
    await db.end();
  });

  it("inserir como app_user devolve número a partir de 1001", async () => {
    const { number } = await newTicket(A);
    expect(number).toBeGreaterThanOrEqual(1001);
  });

  it("o salão A não lê, não grava e não altera o que é do salão B", async () => {
    await db`insert into support_ticket_messages (ticket_id, tenant_id, author, body)
      values (${ticketB}, ${B}, 'team', 'resposta para B')`;
    expect(await asApp(A, (tx) => tx`select 1 from support_tickets where id = ${ticketB}`)).toHaveLength(0);
    expect(await asApp(A, (tx) => tx`select 1 from support_ticket_messages where ticket_id = ${ticketB}`)).toHaveLength(0);
    await expect(
      asApp(A, (tx) => tx`insert into support_tickets (tenant_id, source, title) values (${B}, 'app', 'x')`),
    ).rejects.toMatchObject(SEM_PERMISSAO);
    await expect(write(B, ticketB, "customer", null, "none")).resolves.toHaveLength(1);
    await expect(
      asApp(A, (tx) => tx`insert into support_ticket_messages (ticket_id, tenant_id, author, body)
                          values (${ticketB}, ${B}, 'customer', 'x')`),
    ).rejects.toMatchObject(SEM_PERMISSAO);
    // Com o próprio tenant_id, mas pendurada no chamado do outro
    await expect(write(A, ticketB, "customer", null, "none")).rejects.toMatchObject(SEM_PERMISSAO);
    const closed = await asApp(
      A,
      (tx) => tx`update support_tickets set status = 'resolved', resolved_at = now() where id = ${ticketB} returning id`,
    );
    expect(closed).toHaveLength(0);
    const read = await asApp(
      A,
      (tx) => tx`update support_ticket_messages set read_at = now() where ticket_id = ${ticketB} returning id`,
    );
    expect(read).toHaveLength(0);
  });

  it("chamado sem salão só o servidor vê", async () => {
    expect(await db`select 1 from support_tickets where id = ${semSalao}`).toHaveLength(1);
    for (const tenant of [A, ""])
      expect(await asApp(tenant, (tx) => tx`select 1 from support_tickets where id = ${semSalao}`)).toHaveLength(0);
  });

  it("app_user só abre chamado pelo app e em aberto", async () => {
    await expect(
      asApp(A, (tx) => tx`insert into support_tickets (tenant_id, source, title) values (${A}, 'whatsapp', 'x')`),
    ).rejects.toMatchObject(SEM_PERMISSAO);
    await expect(
      asApp(A, (tx) => tx`insert into support_tickets (tenant_id, source, title, status, resolved_at)
                          values (${A}, 'app', 'x', 'resolved', now())`),
    ).rejects.toMatchObject(SEM_PERMISSAO);
  });

  it("app_user não escolhe número, confirmação nem id do WhatsApp ao gravar", async () => {
    const { id } = await newTicket(A);
    for (const run of [
      (tx: postgres.TransactionSql) => tx`insert into support_tickets (tenant_id, source, title, number)
        overriding system value values (${A}, 'app', 'x', 999999)`,
      (tx: postgres.TransactionSql) => tx`insert into support_tickets (tenant_id, source, title, confirmed_at)
        values (${A}, 'app', 'x', now())`,
      (tx: postgres.TransactionSql) => tx`insert into support_ticket_messages (ticket_id, tenant_id, author, body, external_id)
        values (${id}, ${A}, 'customer', 'x', 'wamid.alheio')`,
    ])
      await expect(asApp(A, run)).rejects.toMatchObject(SEM_PERMISSAO);
  });

  it("app_user escreve como cliente, ou o aviso de recebido; nunca como equipe", async () => {
    const { id } = await newTicket(A);
    await expect(write(A, id, "customer", null, "none")).resolves.toHaveLength(1);
    await expect(write(A, id, "system", "received", "none")).resolves.toHaveLength(1);
    await expect(write(A, id, "system", "received", "pending")).resolves.toHaveLength(1);
    for (const [author, kind, status] of [
      ["team", "reply", "none"],
      ["customer", null, "pending"],
      ["system", "resolve", "pending"],
      ["system", null, "none"],
      ["system", "received", "sent"],
    ] as const)
      await expect(write(A, id, author, kind, status), `${author}/${kind}/${status}`).rejects.toMatchObject(SEM_PERMISSAO);
  });

  it("in_app nasce falso, o app_user grava na abertura e não muda depois", async () => {
    const { id } = await newTicket(A);
    const [before] = await db`select in_app from support_tickets where id = ${id}`;
    expect(before!.in_app).toBe(false);
    const [opened] = await asApp(
      A,
      (tx) => tx`insert into support_tickets (tenant_id, source, title, in_app) values (${A}, 'app', 'x', true)
                 returning in_app`,
    );
    expect(opened!.in_app).toBe(true);
    await expect(
      asApp(A, (tx) => tx`update support_tickets set in_app = true where id = ${id}`),
    ).rejects.toMatchObject(SEM_PERMISSAO);
  });

  it("o lembrete 'nudge' é só do servidor", async () => {
    const { id } = await newTicket(A);
    await expect(write(A, id, "system", "nudge", "pending")).rejects.toMatchObject(SEM_PERMISSAO);
    await expect(db`insert into support_ticket_messages (ticket_id, tenant_id, author, body, wa_kind, wa_status)
      values (${id}, ${A}, 'system', 'lembrete', 'nudge', 'pending')`).resolves.toBeDefined();
  });

  it("app_user muda só a situação e a leitura, e não apaga nada", async () => {
    const { id } = await newTicket(A);
    await db`insert into support_ticket_messages (ticket_id, tenant_id, author, body) values (${id}, ${A}, 'team', 'pronto')`;
    const done = await asApp(
      A,
      (tx) => tx`update support_tickets set status = 'resolved', waiting_since = null, status_changed_at = now(),
                 resolved_at = now(), confirmed_at = now() where id = ${id} returning id`,
    );
    expect(done).toHaveLength(1);
    const read = await asApp(
      A,
      (tx) => tx`update support_ticket_messages set read_at = now() where ticket_id = ${id} returning id`,
    );
    expect(read).toHaveLength(1);
    // A leitura da mensagem do cliente é da equipe
    await write(A, id, "customer", null, "none");
    const own = await asApp(
      A,
      (tx) => tx`update support_ticket_messages set read_at = now()
                 where ticket_id = ${id} and author = 'customer' returning id`,
    );
    expect(own).toHaveLength(0);
    for (const run of [
      (tx: postgres.TransactionSql) => tx`update support_tickets set title = 'x' where id = ${id}`,
      (tx: postgres.TransactionSql) => tx`update support_ticket_messages set body = 'x' where ticket_id = ${id}`,
      (tx: postgres.TransactionSql) => tx`delete from support_ticket_messages where ticket_id = ${id}`,
      (tx: postgres.TransactionSql) => tx`delete from support_tickets where id = ${id}`,
    ])
      await expect(asApp(A, run)).rejects.toMatchObject(SEM_PERMISSAO);
  });

  it("external_id repetido é recusado", async () => {
    const insert = () => db`insert into support_ticket_messages (ticket_id, author, body, external_id)
      values (${semSalao}, 'customer', 'oi', 'wamid.repetido')`;
    await insert();
    await expect(insert()).rejects.toMatchObject({ code: "23505" });
  });

  it("a cópia vira um chamado por salão: aberto se o salão falou por último, senão resolvido", async () => {
    await db`truncate tenants cascade`;
    const [{ id: esperando }] = await db`insert into tenants (name) values ('Esperando') returning id`;
    const [{ id: respondido }] = await db`insert into tenants (name) values ('Respondido') returning id`;
    const [{ id: soEquipe }] = await db`insert into tenants (name) values ('Só equipe') returning id`;
    await db`insert into tenants (name) values ('Sem conversa')`;
    const old = (tenant: string, author: string, user: string, body: string, at: string, readAt: string | null = null) =>
      db`insert into support_messages (tenant_id, author, user_id, body, created_at, read_at)
         values (${tenant}, ${author}, ${user}, ${body}, ${at}, ${readAt})`;
    await old(esperando, "salon", ANA, "primeira", "2026-12-01T10:00:00Z", "2026-12-01T11:00:00Z");
    await old(esperando, "admin", DONO, "resposta", "2026-12-01T11:00:00Z");
    await old(esperando, "salon", ANA, "de novo", "2026-12-02T09:00:00Z");
    await old(respondido, "salon", ANA, "dúvida", "2026-12-03T10:00:00Z");
    await old(respondido, "admin", DONO, "feito", "2026-12-03T12:00:00Z");
    await old(soEquipe, "admin", DONO, "bem-vinda", "2026-12-04T10:00:00Z");

    const block = readFileSync(MIGRATION, "utf8").split("-- COPIA:INICIO")[1]!.split("-- COPIA:FIM")[0]!;
    await db.unsafe(block);

    const tickets = await db`select * from support_tickets order by created_at`;
    expect(tickets).toHaveLength(3);
    const common = { title: "Conversa anterior", source: "app", opened_by: null, phone: null, phone_key: null };
    expect(tickets[0]).toMatchObject({
      ...common,
      tenant_id: esperando,
      status: "open",
      waiting_since: new Date("2026-12-02T09:00:00Z"),
      resolved_at: null,
      created_at: new Date("2026-12-01T10:00:00Z"),
    });
    expect(tickets[1]).toMatchObject({
      ...common,
      tenant_id: respondido,
      status: "resolved",
      waiting_since: null,
      resolved_at: new Date("2026-12-03T12:00:00Z"),
      status_changed_at: new Date("2026-12-03T12:00:00Z"),
      created_at: new Date("2026-12-03T10:00:00Z"),
    });
    expect(tickets[2]).toMatchObject({ ...common, tenant_id: soEquipe, status: "resolved", waiting_since: null });

    const messages = await db`
      select author, user_id, body, read_at, wa_status, wa_kind, tenant_id from support_ticket_messages
      where ticket_id = ${tickets[0]!.id} order by created_at`;
    expect(messages.map((m) => [m.author, m.user_id, m.body])).toEqual([
      ["customer", ANA, "primeira"],
      ["team", DONO, "resposta"],
      ["customer", ANA, "de novo"],
    ]);
    expect(messages[0]!.read_at).toEqual(new Date("2026-12-01T11:00:00Z"));
    expect(messages.every((m) => m.wa_status === "none" && m.wa_kind === null && m.tenant_id === esperando)).toBe(true);
    const [{ n }] = await db`select count(*)::int as n from support_messages`;
    expect(n).toBe(6);
  });
});
