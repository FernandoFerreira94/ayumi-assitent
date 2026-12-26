// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

d("modelos na Meta (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let mt: typeof import("@/features/messaging/meta-templates");
  let T: string;
  let calls: { method: string; url: string; body: string }[];

  const fake = (respond: (url: string, body: string) => Response) =>
    vi.fn(async (u: string, init?: RequestInit) => {
      const body = String(init?.body ?? "");
      calls.push({ method: init?.method ?? "GET", url: String(u), body });
      return respond(String(u), body);
    }) as unknown as typeof fetch;

  const account = () => ({ tenantId: T, wabaId: "waba-1", phoneNumberId: "pn-1", token: "EAAFAKE", graphVersion: "v99.0" });
  const rows = () => admin`select key, status, category, rejected_reason from whatsapp_meta_templates where tenant_id = ${T} order by key`;

  beforeAll(async () => {
    assertTestDatabase();
    mt = await import("@/features/messaging/meta-templates");
    admin = postgres(url!, { max: 1, onnotice: () => {} });
  });
  beforeEach(async () => {
    calls = [];
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_provider) values ('Salão Meta', 'meta') returning id`;
    await admin`insert into whatsapp_meta_accounts (tenant_id, waba_id, phone_number_id, access_token) values (${T}, 'waba-1', 'pn-1', 'cifrado')`;
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  it("submitTemplates cria os 11 modelos, grava o estado e não repete os já gravados", async () => {
    const f = fake(() => json({ id: "1", status: "PENDING", category: "UTILITY" }));
    await mt.submitTemplates(account(), f);
    expect(calls).toHaveLength(11);
    expect(calls.every((c) => c.method === "POST" && c.url === "https://graph.facebook.com/v99.0/waba-1/message_templates")).toBe(true);
    expect(await rows()).toHaveLength(11);
    await mt.submitTemplates(account(), f);
    expect(calls).toHaveLength(11);
  });

  it("modelo que já existe (subcode 2388024) e erro 500 não impedem os outros", async () => {
    await mt.submitTemplates(
      account(),
      fake((_u, body) => {
        const name = JSON.parse(body).name;
        if (name === "bubbly_lembrete") return json({ error: { code: 100, error_subcode: 2388024 } }, 400);
        if (name === "bubbly_cobranca") return json({ error: { code: 1 } }, 500);
        return json({ status: "PENDING", category: "UTILITY" });
      }),
    );
    const keys = (await rows()).map((r) => r.key);
    expect(keys).toHaveLength(9);
    expect(keys).not.toContain("lembrete");
    expect(keys).not.toContain("cobranca");
  });

  it("syncTemplates segue a paginação da Meta, ignora o que não é nosso e grava por upsert", async () => {
    await admin`insert into whatsapp_meta_templates (tenant_id, key, status, category) values (${T}, 'lembrete', 'PENDING', 'UTILITY')`;
    await mt.syncTemplates(
      account(),
      fake((u) =>
        u.includes("after=2")
          ? json({ data: [{ name: "bubbly_cobranca", status: "REJECTED", category: "UTILITY", rejected_reason: "INVALID_FORMAT", language: "pt_BR" }], paging: { next: "https://evil.example/v99.0/x" } })
          : json({
              data: [
                { name: "bubbly_lembrete", status: "APPROVED", category: "UTILITY", rejected_reason: "NONE", language: "pt_BR" },
                { name: "bubbly_pacote", status: "APPROVED", category: "UTILITY", language: "en_US" },
                { name: "outro_modelo", status: "APPROVED", category: "UTILITY", language: "pt_BR" },
              ],
              paging: { next: "https://graph.facebook.com/v99.0/waba-1/message_templates?after=2&access_token=EAAFAKE" },
            }),
      ),
    );
    expect(calls).toHaveLength(2);
    expect(calls[1].url).not.toContain("EAAFAKE");
    expect(await rows()).toEqual([
      { key: "cobranca", status: "REJECTED", category: "UTILITY", rejected_reason: "INVALID_FORMAT" },
      { key: "lembrete", status: "APPROVED", category: "UTILITY", rejected_reason: null },
    ]);
    const [a] = await admin`select templates_synced_at from whatsapp_meta_accounts where tenant_id = ${T}`;
    expect(a.templates_synced_at).not.toBeNull();
  });
});
