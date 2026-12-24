// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const SEM_PERMISSAO = { code: "42501" };

d("agente de chamados: tabelas e RLS (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let A = "";
  let B = "";
  let apptA = "";
  let ticket = "";

  const asApp = <T>(tenant: string, fn: (tx: postgres.TransactionSql) => Promise<T>) =>
    db.begin(async (tx) => {
      await tx`select set_config('app.tenant_id', ${tenant}, true)`;
      await tx`set local role app_user`;
      return fn(tx);
    });

  const fail = (tenant: string, appointment: string, tx: postgres.TransactionSql) =>
    tx`insert into message_send_failures (tenant_id, appointment_id, kind, reason)
       values (${tenant}, ${appointment}, 'booking', 'offline')`;

  const startRun = () => db`insert into support_ticket_runs (ticket_id, trigger, status, seen_until)
    values (${ticket}, 'opened', 'running', now()) returning id`;

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    await db`truncate tenants cascade`;
    [{ id: A }] = await db`insert into tenants (name) values ('Salão A') returning id`;
    [{ id: B }] = await db`insert into tenants (name) values ('Salão B') returning id`;
    const [{ id: service }] =
      await db`insert into services (tenant_id,name,duration_min,price_cents) values (${A},'Gel',60,10000) returning id`;
    const [{ id: client }] =
      await db`insert into clients (tenant_id,name,phone_e164) values (${A},'Bia','+5511987650001') returning id`;
    [{ id: apptA }] = await db`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,price_cents)
      values (${A},${client},${service},'2026-11-10T18:00:00Z','2026-11-10T19:00:00Z',10000) returning id`;
    [{ id: ticket }] =
      await db`insert into support_tickets (tenant_id, source, title) values (${A}, 'app', 'Dúvida') returning id`;
  });
  afterAll(async () => {
    await db`truncate tenants cascade`;
    await db.end();
  });

  it("o salão B não lê, não altera e não grava a falha do salão A", async () => {
    await asApp(A, (tx) => fail(A, apptA, tx));
    expect(await asApp(A, (tx) => tx`select 1 from message_send_failures`)).toHaveLength(1);
    expect(await asApp(B, (tx) => tx`select 1 from message_send_failures`)).toHaveLength(0);
    const changed = await asApp(B, (tx) => tx`update message_send_failures set attempts = 9 returning 1`);
    expect(changed).toHaveLength(0);
    await expect(asApp(B, (tx) => fail(A, apptA, tx))).rejects.toMatchObject(SEM_PERMISSAO);
    // Com o próprio tenant_id, mas pendurada no horário do outro
    await expect(asApp(B, (tx) => fail(B, apptA, tx))).rejects.toMatchObject(SEM_PERMISSAO);
    await expect(asApp(A, (tx) => tx`delete from message_send_failures`)).rejects.toMatchObject(SEM_PERMISSAO);
  });

  it("app_user não lê nem grava investigações", async () => {
    await expect(asApp(A, (tx) => tx`select 1 from support_ticket_runs`)).rejects.toMatchObject(SEM_PERMISSAO);
    await expect(
      asApp(A, (tx) => tx`insert into support_ticket_runs (ticket_id, trigger, status, seen_until)
                          values (${ticket}, 'opened', 'running', now())`),
    ).rejects.toMatchObject(SEM_PERMISSAO);
  });

  it("recusa duas investigações rodando no mesmo chamado, e aceita depois que a primeira termina", async () => {
    await startRun();
    await expect(startRun()).rejects.toMatchObject({ code: "23505" });
    await db`update support_ticket_runs set status = 'done' where ticket_id = ${ticket}`;
    await expect(startRun()).resolves.toHaveLength(1);
  });

  it("aceita wa_kind 'check'; agente nasce desligado", async () => {
    await expect(
      db`insert into support_ticket_messages (ticket_id, tenant_id, author, body, wa_kind)
         values (${ticket}, ${A}, 'team', 'Deu certo?', 'check') returning id`,
    ).resolves.toHaveLength(1);
    await db`insert into platform_support_contact (phone_e164, updated_by) values ('+5511999990000', 't')
             on conflict (id) do nothing`;
    const [row] = await db`select ticket_agent_since, failures_since from platform_support_contact`;
    expect(row!.ticket_agent_since).toBeNull();
    expect(row!.failures_since).toBeInstanceOf(Date);
    await db`delete from platform_support_contact where updated_by = 't'`;
  });
});
