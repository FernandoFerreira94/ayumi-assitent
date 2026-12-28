// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

d("retenção de dados (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let runRetention: typeof import("@/features/retention/run").runRetention;

  beforeAll(async () => {
    ({ runRetention } = await import("@/features/retention/run"));
    admin = postgres(url!, { max: 1 });
    await admin`truncate tenants cascade`;
    await admin`truncate access_log`;
  });
  afterAll(async () => admin.end());

  it("apaga acesso com mais de 200 dias e conversa com mais de 12 meses; mantém o resto", async () => {
    const [{ id: T }] = await admin`insert into tenants (name) values ('R') returning id`;
    const [{ id: C }] =
      await admin`insert into clients (tenant_id,name,phone_e164) values (${T},'Cli','+5511900000009') returning id`;
    const now = new Date("2026-11-13T12:00:00Z");
    await admin`insert into access_log (user_id, created_at) values ('u', '2026-04-01T00:00:00Z'), ('u', '2026-10-01T00:00:00Z')`;
    await admin`insert into messages (tenant_id,client_id,direction,kind,body,created_at)
      values (${T},${C},'in','client','velha','2025-10-01T00:00:00Z'), (${T},${C},'in','client','nova','2026-10-01T00:00:00Z')`;
    await admin`insert into unclear_replies (tenant_id,client_id,question,body,decision,created_at)
      values (${T},${C},'reminder','velha','alerted','2026-08-01T00:00:00Z'), (${T},${C},'reminder','nova','silent','2026-10-01T00:00:00Z')`;
    const r = await runRetention(now);
    expect(r).toMatchObject({ accessLogs: 1, messages: 1, unclear: 1 });
    expect((await admin`select body from unclear_replies`).map((m) => m.body)).toEqual(["nova"]);
    expect((await admin`select body from messages`).map((m) => m.body)).toEqual(["nova"]);
    expect(await admin`select id from access_log`).toHaveLength(1);
  });

  it("Agenda automática: conversa sem cadastro sai com 30 dias parada; a de cliente fica; gasto sai com 12 meses", async () => {
    const [{ id }] = await admin`insert into tenants (name) values ('IA') returning id`;
    const [{ id: c }] = await admin`insert into clients (tenant_id,name,phone_e164) values (${id},'Cli','+5511900000010') returning id`;
    const conv = (phone: string, client: string | null, last: string) =>
      admin`insert into ai_conversations (tenant_id, phone, client_id, last_in_at, created_at) values (${id}, ${phone}, ${client}, ${last}, '2026-08-01T00:00:00Z') returning id`;
    const [{ id: old }] = await conv("+5511900000011", null, "2026-10-13T00:00:00Z");
    await conv("+5511900000012", null, "2026-10-15T12:00:00Z");
    await conv("+5511900000010", c, "2026-08-02T00:00:00Z");
    await admin`insert into ai_guest_messages (tenant_id, conversation_id, direction, body) values (${id}, ${old}, 'in', 'oi')`;
    await admin`insert into ai_runs (tenant_id, conversation_id, output, model, prompt_version, created_at) values
      (${id}, ${old}, 'reply', 'm', '1', '2026-10-13T00:00:00Z'), (${id}, null, 'reply', 'm', '1', '2025-11-01T00:00:00Z')`;
    expect(await runRetention(new Date("2026-11-13T12:00:00Z"))).toMatchObject({ aiGuests: 1, aiRuns: 1 });
    expect((await admin`select phone from ai_conversations order by phone`).map((r) => r.phone)).toEqual(["+5511900000010", "+5511900000012"]);
    expect(await admin`select id from ai_guest_messages`).toHaveLength(0);
    expect(await admin`select conversation_id from ai_runs`).toEqual([{ conversation_id: null }]);
  });

  it("apaga a tradução de ids da Gupshup com mais de 90 dias", async () => {
    const [{ id }] = await admin`insert into tenants (name) values ('G') returning id`;
    await admin`insert into whatsapp_gupshup_ids (tenant_id, wamid, gs_id, created_at)
      values (${id}, 'velho', 'gs-1', '2026-08-01T00:00:00Z'), (${id}, 'novo', 'gs-2', '2026-10-01T00:00:00Z')`;
    expect(await runRetention(new Date("2026-11-13T12:00:00Z"))).toMatchObject({ gupshupIds: 1 });
    expect((await admin`select wamid from whatsapp_gupshup_ids`).map((r) => r.wamid)).toEqual(["novo"]);
  });

  it("contato sem conta sai com 180 dias parado, o com conta fica; pedido do dono sai com 90 dias", async () => {
    await admin`truncate platform_leads, owner_wa_requests`;
    const [{ id }] = await admin`insert into tenants (name) values ('L') returning id`;
    const now = new Date("2026-11-13T12:00:00Z");
    const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
    const lead = (name: string, phone: string, tenant: string | null, days: number) =>
      admin`insert into platform_leads (name, phone_e164, tenant_id, updated_at) values (${name}, ${phone}, ${tenant}, ${ago(days)})`;
    await lead("velho", "+5511900000021", null, 181);
    await lead("novo", "+5511900000022", null, 179);
    await lead("conta", "+5511900000023", id, 400);
    const req = (m: string, days: number) =>
      admin`insert into owner_wa_requests (message_id, phone, payload, status, expires_at, created_at)
        values (${m}, '+5511900000024', '{}'::jsonb, 'done', ${ago(days)}, ${ago(days)})`;
    await req("a", 91);
    await req("b", 89);
    expect(await runRetention(now)).toMatchObject({ leads: 1, ownerRequests: 1 });
    expect((await admin`select name from platform_leads order by name`).map((r) => r.name)).toEqual(["conta", "novo"]);
    expect((await admin`select message_id from owner_wa_requests`).map((r) => r.message_id)).toEqual(["b"]);
  });
});
