// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PushPayload, PushPort } from "@/features/push/port";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2030-05-14T12:00:00-03:00");
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);

d("Agenda automática: avisos à pessoa (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let run: typeof import("@/features/agenda-ia/notify").sendAgentAlerts;
  let T: string, cli: string;
  const user = `ia-dona-${Date.now()}`;
  const sent: PushPayload[] = [];
  const port: PushPort = { send: async (_s, p) => void sent.push(p) };

  beforeAll(async () => {
    assertTestDatabase();
    db = postgres(url!, { max: 2, onnotice: () => {} });
    run = (await import("@/features/agenda-ia/notify")).sendAgentAlerts;
    await db`insert into "user" (id, name, email, "createdAt") values (${user}, 'Dona', ${user + "@x.com"}, now())`;
  });
  afterAll(async () => {
    await db`delete from tenants`;
    await db`delete from "user" where id = ${user}`;
    await db.end();
  });
  beforeEach(async () => {
    sent.length = 0;
    await db`delete from tenants`;
    T = (await db`insert into tenants (name) values ('Conta') returning id`)[0]!.id;
    cli = (await db`insert into clients (tenant_id, name, phone_e164) values (${T}, 'Ana Lima', '+5511911112222') returning id`)[0]!.id;
    await db`insert into memberships (user_id, tenant_id, role) values (${user}, ${T}, 'owner')`;
    await db`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth) values (${T}, ${user}, ${"https://push.test/" + user}, 'p', 'a')`;
  });
  const handoff = (client: string | null, phone = "+5511911112222") =>
    db`insert into ai_conversations (tenant_id, phone, client_id, state, notify_at) values (${T}, ${phone}, ${client}, 'human', ${NOW})`;

  it("chamou a pessoa: avisa uma vez, com a conversa certa", async () => {
    await handoff(cli);
    await handoff(null, "+5511933334444");
    await run(port, later(1));
    await run(port, later(2));
    expect(sent.map((s) => [s.title, s.url]).sort()).toEqual([
      ["Alguém novo precisa de você", "/ajustes/agenda-automatica"],
      ["Ana precisa de você na conversa", `/agenda?conversa=${cli}`],
    ]);
  });

  it("a pessoa já respondeu: não avisa", async () => {
    await handoff(cli);
    await db`insert into messages (tenant_id, client_id, direction, kind, body, created_at) values (${T}, ${cli}, 'out', 'phone', 'oi', ${later(1)})`;
    await run(port, later(2));
    expect(sent).toEqual([]);
  });

  it("de noite espera as 6h", async () => {
    await handoff(cli);
    await run(port, new Date("2030-05-14T23:00:00-03:00"));
    expect(sent).toEqual([]);
    await run(port, new Date("2030-05-15T06:00:00-03:00"));
    expect(sent).toHaveLength(1);
  });

  it("80% e 100% das conversas saem uma vez cada, mesmo com rodadas ao mesmo tempo", async () => {
    await db`insert into ai_usage (tenant_id, month, conversations) values (${T}, '2030-05-01', 120)`;
    await Promise.all([run(port, NOW), run(port, NOW)]);
    await run(port, NOW);
    expect(sent.map((s) => s.title)).toEqual(["A IA já atendeu 120 de 150 conversas"]);
    await db`update ai_usage set conversations = 150`;
    await run(port, NOW);
    await run(port, NOW);
    expect(sent.map((s) => s.title).slice(1)).toEqual(["A IA parou até 1º de junho"]);
  });
});
