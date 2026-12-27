// @vitest-environment node
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Role } from "@/features/team/permissions";
import { assertTestDatabase } from "../db-guard";

vi.mock("@/features/admin/guard", () => ({ requireAdmin: async () => ({ userId: "u" }) }));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("chamados no Admin: fila, envios da equipe e destino do push (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let read: typeof import("@/features/chamados/admin");
  let write: typeof import("@/features/chamados/admin-write");
  let push: typeof import("@/features/push/core");
  let client: typeof import("@/db/client");
  let core: typeof import("@/features/chamados/core");
  let tid = "";
  const users: string[] = [];
  const member = async (role: Role) => {
    const id = `cham-adm-${randomUUID()}`;
    users.push(id);
    await db`insert into "user" (id, name, email) values (${id}, ${role}, ${id + "@t.test"})`;
    await db`insert into memberships (user_id, tenant_id, role) values (${id}, ${tid}, ${role})`;
    return id;
  };
  let owner = "";
  let opener = "";
  let colleague = "";
  let team = "";

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 1, onnotice: () => {} });
    read = await import("@/features/chamados/admin");
    write = await import("@/features/chamados/admin-write");
    push = await import("@/features/push/core");
    client = await import("@/db/client");
    core = await import("@/features/chamados/core");
    [{ id: tid }] = await db`insert into tenants (name) values ('Salão Fila') returning id`;
    owner = await member("owner");
    opener = await member("professional");
    colleague = await member("reception");
    team = `cham-adm-team-${randomUUID()}`;
    users.push(team);
    await db`insert into "user" (id, name, email) values (${team}, 'Dono', ${team + "@t.test"})`;
  });
  afterAll(async () => {
    await db`delete from tenants where id = ${tid}`;
    await db`delete from "user" where id in ${db(users)}`;
    await db.end();
  });

  /** Chamado esperando a equipe há `hours` horas. */
  async function ticket(hours = 1) {
    const [t] = await db`
      insert into support_tickets (tenant_id, opened_by, source, reason, title, waiting_since)
      values (${tid}, ${opener}, 'app', 'bug', 'Lembrete não sai', now() - make_interval(hours => ${hours}::int))
      returning number`;
    return Number(t!.number);
  }
  const row = async (n: number) => (await db`select * from support_tickets where number = ${n}`)[0]!;
  const send = (n: number, kind: "reply" | "ask" | "resolve", body = "Já voltou") =>
    write.teamWrite(n, kind, team, body, new Date());
  const listed = async (tab: "voce" | "cliente" | "resolvidos", mine: number[]) =>
    (await read.listAdminTickets(tab)).map((t) => t.number).filter((n) => mine.includes(n));

  it("quem espera há mais tempo vem primeiro, com o nome do salão", async () => {
    const recent = await ticket(1);
    const old = await ticket(30);
    const spoke = await ticket(50);
    await send(spoke, "reply");
    expect(await listed("voce", [recent, old, spoke])).toEqual([old, recent, spoke]);
    const t = (await read.listAdminTickets("voce")).find((x) => x.number === old)!;
    expect(t).toMatchObject({ salonName: "Salão Fila", reason: "bug", phone: null });
  });

  it("a fila marca o chamado com aviso que falhou, também nos resolvidos", async () => {
    const [ok, bad] = [await ticket(), await ticket()];
    await send(ok, "resolve");
    await send(bad, "resolve");
    await db`update support_ticket_messages set wa_status = 'failed'
      where ticket_id = (select id from support_tickets where number = ${bad})`;
    const rows = await read.listAdminTickets("resolvidos");
    expect([ok, bad].map((n) => rows.find((t) => t.number === n)!.unsent)).toEqual([false, true]);
  });

  it("pedir informação põe em Esperando você e zera a espera", async () => {
    const n = await ticket();
    const before = await read.countNeedsTeam();
    expect(await send(n, "ask", "Qual tela?")).toEqual({ tenantId: tid, openedBy: opener });
    expect(await row(n)).toMatchObject({ status: "waiting", waiting_since: null, resolved_at: null });
    expect(await read.countNeedsTeam()).toBe(before - 1);
    expect(await listed("cliente", [n])).toEqual([n]);
    const detail = await read.getAdminTicket(n);
    expect(detail!.tenantId).toBe(tid);
    expect(detail!.messages).toMatchObject([{ author: "team", body: "Qual tela?", waStatus: "none" }]);
    const [m] = await db`select wa_kind, user_id from support_ticket_messages m
      join support_tickets t on t.id = m.ticket_id where t.number = ${n}`;
    expect(m).toEqual({ wa_kind: "ask", user_id: team });
  });

  it("resolver preenche resolved_at e limpa a confirmação; resolvido não aceita resposta", async () => {
    const n = await ticket();
    await db`update support_tickets set confirmed_at = now() where number = ${n}`;
    await send(n, "resolve");
    const t = await row(n);
    expect(t).toMatchObject({ status: "resolved", waiting_since: null, confirmed_at: null });
    expect(t.resolved_at).not.toBeNull();
    expect(await send(n, "reply")).toBeNull();
    const [c] = await db`select count(*)::int as n from support_ticket_messages m
      join support_tickets t on t.id = m.ticket_id where t.number = ${n}`;
    expect(c!.n).toBe(1);
    expect(await listed("resolvidos", [n])).toEqual([n]);
    expect(await send(999_999_999, "reply")).toBeNull();
  });

  it("equipe resolve e cliente responde ao mesmo tempo: nada se perde e a situação fecha com a tabela", async () => {
    const n = await ticket();
    const viewer = { userId: owner, role: "owner" as const };
    const [done, reply] = await Promise.all([
      send(n, "resolve", "Resolvido aqui"),
      client.withTenant(tid, (tx) => core.writeToTicket(tx, viewer, n, "Cheguei junto", new Date())),
    ]);
    expect(done).not.toBeNull();
    const messages = await db`select m.body from support_ticket_messages m
      join support_tickets t on t.id = m.ticket_id where t.number = ${n}`;
    expect(messages.map((m) => m.body).sort()).toEqual(["Cheguei junto", "Resolvido aqui"]);
    const t = await row(n);
    // Quem pegou a trava primeiro decide: resposta antes, fica resolvido; depois, reabre
    expect(["sent", "reopened"]).toContain(reply);
    expect(t.status).toBe(reply === "reopened" ? "open" : "resolved");
    expect(t.resolved_at === null).toBe(t.status !== "resolved");
  });

  it("chamado sem conta aceita resposta e mostra o telefone", async () => {
    const [t] = await db`insert into support_tickets (phone, phone_key, source, title)
      values ('+5512992180009', '1292180009', 'whatsapp', 'Sem conta') returning number`;
    const n = Number(t!.number);
    expect(await send(n, "reply")).toEqual({ tenantId: null, openedBy: null });
    expect(await read.getAdminTicket(n)).toMatchObject({ salonName: null, tenantId: null, phone: "+5512992180009" });
    await db`delete from support_tickets where number = ${n}`;
  });

  it("o detalhe diz se a pessoa responde no sistema; salão encerrado não", async () => {
    const n = await ticket();
    const inApp = async () => (await read.getAdminTicket(n))!.inApp;
    expect(await inApp()).toBe(false);
    await db`update support_tickets set in_app = true where number = ${n}`;
    expect(await inApp()).toBe(true);
    await db`update tenants set closed_at = now() where id = ${tid}`;
    try {
      expect(await inApp()).toBe(false);
    } finally {
      await db`update tenants set closed_at = null where id = ${tid}`;
    }
  });

  it("o push vai para a dona e quem abriu, não para a colega", async () => {
    for (const u of [owner, opener, colleague]) {
      await db`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth)
        values (${tid}, ${u}, ${"https://push.test/" + u}, 'k', 'a')`;
    }
    const got: string[] = [];
    const port = { send: async (s: { endpoint: string }) => void got.push(s.endpoint) };
    const only = await write.pushTargets(tid, opener, false);
    await client.withTenant(tid, (tx) => push.sendToAll(tx, port, { title: "t", body: "b", url: "/" }, only));
    expect(got.sort()).toEqual([owner, opener].map((u) => "https://push.test/" + u).sort());
  });

  it("o push que espera resposta vai só para quem abriu; sem autor, para os donos", async () => {
    expect(await write.pushTargets(tid, opener, true)).toEqual(new Set([opener]));
    expect(await write.pushTargets(tid, null, true)).toEqual(new Set([owner]));
    expect(await write.pushTargets(tid, null, false)).toEqual(new Set([owner]));
  });

  it("não reenvia a pergunta de um chamado que já não espera resposta", async () => {
    const n = await ticket();
    await send(n, "ask", "Qual tela?");
    const [m] = await db`update support_ticket_messages set wa_status = 'failed'
      where ticket_id = (select id from support_tickets where number = ${n}) returning id`;
    await send(n, "reply");
    expect(await write.teamRetry(m!.id, new Date())).toBe("not_waiting");
    expect((await read.getAdminTicket(n))!.messages[0]).toMatchObject({ waStatus: "failed", noRetry: true });
    await send(n, "ask", "E agora?");
    expect(await write.teamRetry(m!.id, new Date())).toEqual({ tenantId: tid });
  });

  it("lembrete: pulado não ganha selo; o que falhou só reenvia com o chamado esperando", async () => {
    const n = await ticket();
    await send(n, "ask", "Qual tela?");
    const [m] = await db`insert into support_ticket_messages (ticket_id, tenant_id, author, body, wa_kind, wa_status)
      select id, tenant_id, 'system', 'Lembrete', 'nudge', 'skipped' from support_tickets where number = ${n}
      returning id`;
    const nudge = async () => (await read.getAdminTicket(n))!.messages.find((x) => x.id === m!.id);
    expect(await nudge()).toMatchObject({ waStatus: "none" });
    await db`update support_ticket_messages set wa_status = 'failed' where id = ${m!.id}`;
    await send(n, "reply");
    expect(await write.teamRetry(m!.id, new Date())).toBe("not_waiting");
    expect(await nudge()).toMatchObject({ waStatus: "failed", noRetry: true });
  });

  it("o link antigo do salão leva ao chamado mais recente", async () => {
    const n = await ticket();
    expect(await read.latestTicketOfSalon(tid)).toBe(n);
    expect(await read.latestTicketOfSalon(randomUUID())).toBeNull();
  });
});
