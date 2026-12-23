// @vitest-environment node
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("avisos do dono e conversa antiga (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let core: typeof import("@/features/support/core");
  let write: typeof import("@/features/support/admin-write");
  let client: typeof import("@/db/client");
  const ANA = "sup-ana";
  const BIA = "sup-bia";
  const DONO = "sup-dono";
  let A = "";
  let B = "";

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    core = await import("@/features/support/core");
    write = await import("@/features/support/admin-write");
    client = await import("@/db/client");
    await db`truncate tenants cascade`;
    await db`truncate platform_notices cascade`;
    await db`delete from "user" where id in (${ANA}, ${BIA}, ${DONO})`;
    await db`insert into "user" (id, name, email) values
      (${ANA}, 'Ana', 'ana-sup@t.test'), (${BIA}, 'Bia', 'bia-sup@t.test'), (${DONO}, 'Dono', 'dono-sup@t.test')`;
    [{ id: A }] = await db`insert into tenants (name) values ('Salão A') returning id`;
    [{ id: B }] = await db`insert into tenants (name) values ('Salão B') returning id`;
    await db`insert into memberships (user_id, tenant_id) values (${ANA}, ${A}), (${BIA}, ${B})`;
  });
  afterAll(async () => {
    await db`truncate tenants cascade`;
    await db`truncate platform_notices cascade`;
    await db`delete from "user" where id in (${ANA}, ${BIA}, ${DONO})`;
    await db.end();
  });

  // A conversa antiga não tem mais código no app, mas a tabela fica no banco com as mensagens: a RLS continua valendo.
  it("conversa antiga: isolada por salão (RLS) e o app nunca escreve como dono", async () => {
    const insert = (salao: string, user: string, body: string) =>
      client.withTenant(salao, (tx) =>
        tx.execute(sql`insert into support_messages (tenant_id, author, user_id, body) values (${salao}, 'salon', ${user}, ${body})`),
      );
    await insert(A, ANA, "Sou do A");
    await insert(B, BIA, "Sou do B");
    const seenByB = await client.withTenant(B, (tx) => tx.execute<{ body: string }>(sql`select body from support_messages`));
    expect(seenByB.map((m) => m.body)).toEqual(["Sou do B"]);
    await expect(
      client.withTenant(A, (tx) => tx.execute(sql`insert into support_messages (tenant_id, author, body) values (${A}, 'admin', 'falso')`)),
    ).rejects.toThrow();
    await expect(
      client.withTenant(A, (tx) => tx.execute(sql`insert into support_messages (tenant_id, author, body) values (${B}, 'salon', 'invasão')`)),
    ).rejects.toThrow();
    // Não consegue apagar nem editar o texto
    await expect(client.withTenant(A, (tx) => tx.execute(sql`delete from support_messages`))).rejects.toThrow();
    await expect(client.withTenant(A, (tx) => tx.execute(sql`update support_messages set body = 'x'`))).rejects.toThrow();
  });

  it("aviso aparece para todos, some para quem fecha e quando o dono encerra", async () => {
    const id = await write.insertNotice({ title: "Manutenção", body: "Hoje às 23h", tone: "info", days: "" }, DONO);
    const imp = await write.insertNotice({ title: "Importante", body: "Leia", tone: "important", days: 1 }, DONO);
    await write.insertNotice({ title: "Vencido", body: "x", tone: "info", days: 1 }, DONO, new Date(Date.now() - 2 * 86_400_000));
    const forAna = await client.withTenant(A, (tx) => core.liveNoticesFor(tx, ANA));
    expect(forAna.map((n) => n.title)).toEqual(["Importante", "Manutenção"]);
    await client.withTenant(A, (tx) => core.dismissNotice(tx, A, ANA, id));
    await client.withTenant(A, (tx) => core.dismissNotice(tx, A, ANA, id)); // repetir não quebra
    expect((await client.withTenant(A, (tx) => core.liveNoticesFor(tx, ANA))).map((n) => n.title)).toEqual(["Importante"]);
    expect((await client.withTenant(B, (tx) => core.liveNoticesFor(tx, BIA))).map((n) => n.title)).toEqual(["Importante", "Manutenção"]);
    // Salão não grava fechamento em nome de outro salão nem cria aviso
    await expect(
      client.withTenant(A, (tx) => tx.execute(sql`insert into platform_notice_dismissals (notice_id, tenant_id, user_id) values (${imp}, ${B}, ${BIA})`)),
    ).rejects.toThrow();
    await expect(
      client.withTenant(A, (tx) => tx.execute(sql`insert into platform_notices (title, body) values ('x', 'y')`)),
    ).rejects.toThrow();
    expect(await write.endNotice(imp)).toBe(true);
    expect(await write.endNotice(imp)).toBe(false);
    expect((await client.withTenant(B, (tx) => core.liveNoticesFor(tx, BIA))).map((n) => n.title)).toEqual(["Manutenção"]);
  });
});
