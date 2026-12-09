// @vitest-environment node
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const FAKE = "EAAFAKE-token-de-teste";
const PHONE = "+5511933334444";

d("WhatsApp Meta no provedor e no encerramento (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let provider: typeof import("@/features/messaging/provider");
  let purge: typeof import("@/features/billing/purge");
  let writeToken: typeof import("@/features/google/token-crypto").writeToken;
  let M: string; // salão Meta
  let E: string; // salão Evolution
  let client: string;
  let sent: { method: string; url: string; body: string }[];
  const env = (extra: Record<string, string> = {}) =>
    ({ WHATSAPP_META_ENABLED: "1", META_GRAPH_VERSION: "v99.0", ...extra }) as unknown as NodeJS.ProcessEnv;

  const stubFetch = (respond: (url: string) => Response = () => new Response(JSON.stringify({ messages: [{ id: "wamid.9" }], success: true }), { status: 200 })) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (u: string, init?: RequestInit) => {
        sent.push({ method: init?.method ?? "GET", url: String(u), body: String(init?.body ?? "") });
        return respond(String(u));
      }),
    );

  beforeAll(async () => {
    assertTestDatabase();
    process.env.BETTER_AUTH_SECRET = "segredo-de-teste-para-cifrar-0123456789";
    provider = await import("@/features/messaging/provider");
    purge = await import("@/features/billing/purge");
    ({ writeToken } = await import("@/features/google/token-crypto"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
  });
  beforeEach(async () => {
    sent = [];
    await admin`truncate tenants cascade`;
    // Salão Meta que ainda carrega a instância antiga da Evolution (migrou do QR code para o oficial)
    [{ id: M }] = await admin`insert into tenants (name, whatsapp_provider, whatsapp_instance, read_only_since, purge_at)
      values ('Salão Meta', 'meta', 'velha-meta', '2027-01-07T03:00:00Z', '2027-04-07T03:00:00Z') returning id`;
    [{ id: E }] = await admin`insert into tenants (name, whatsapp_instance) values ('Salão Evo', 'evo-1') returning id`;
    await admin`insert into whatsapp_meta_accounts (tenant_id, waba_id, phone_number_id, access_token)
      values (${M}, 'waba-M', 'pn-M', ${await writeToken(FAKE)})`;
    [{ id: client }] = await admin`insert into clients (tenant_id, name, phone_e164) values (${M}, 'Bia', ${PHONE}) returning id`;
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  const loadM = async () => (await provider.loadWaTenant((await import("@/db/client")).getDb(), M))!;
  const inbound = (hoursAgo: number) =>
    admin`insert into messages (tenant_id, client_id, direction, kind, body, external_id, created_at)
      values (${M}, ${client}, 'in', 'client', 'oi', ${"in-" + hoursAgo}, ${new Date(Date.now() - hoursAgo * 3_600_000)})`;

  it("loadWaTenant traz o waba_id da conta", async () => {
    expect((await loadM()).meta?.wabaId).toBe("waba-M");
  });

  it("janela fechada (recebida há 25h): aviso sai como modelo aprovado", async () => {
    await inbound(25);
    stubFetch();
    const port = (await provider.messagingForTenant(await loadM(), env()))!;
    await port.sendNotice(PHONE, { kind: "aniversario", text: "Parabéns, Bia!", vars: { nome: "Bia" } });
    expect(sent).toHaveLength(1);
    const body = JSON.parse(sent[0].body);
    expect(body.type).toBe("template");
    expect(body.template.name).toBe("aniversario");
    expect(body.to).toBe("5511933334444");
  });

  it("janela aberta (recebida há 2h): aviso sai como texto livre", async () => {
    await inbound(2);
    stubFetch();
    const port = (await provider.messagingForTenant(await loadM(), env()))!;
    await port.sendNotice(PHONE, { kind: "aniversario", text: "Parabéns, Bia!", vars: { nome: "Bia" } });
    expect(JSON.parse(sent[0].body).type).toBe("text");
  });

  it("flag desligada: null", async () => {
    expect(await provider.messagingForTenant(await loadM(), { META_GRAPH_VERSION: "v99.0" } as unknown as NodeJS.ProcessEnv)).toBeNull();
  });

  it("tenantIdByInstance não roteia a instância antiga de um salão Meta (null), mas roteia a de um salão Evolution", async () => {
    expect(await provider.tenantIdByInstance("velha-meta")).toBeNull();
    expect(await provider.tenantIdByInstance("evo-1")).toBe(E);
  });

  it("disconnect do admin Meta: DELETE subscribed_apps, remove a instância antiga da Evolution e apaga a conta", async () => {
    stubFetch();
    const admin1 = provider.adminForTenant(await loadM(), env({ EVOLUTION_URL: "http://evo.local", EVOLUTION_API_KEY: "k" }))!;
    await admin1.disconnect();
    expect(sent.map((s) => `${s.method} ${s.url}`)).toEqual([
      "DELETE http://evo.local/instance/logout/velha-meta",
      "DELETE http://evo.local/instance/delete/velha-meta",
      "DELETE https://graph.facebook.com/v99.0/waba-M/subscribed_apps",
    ]);
    expect((await admin`select count(*)::int as n from whatsapp_meta_accounts where tenant_id = ${M}`)[0].n).toBe(0);
  });

  it("disconnect com Evolution fora do ar e 404 na Meta: não falha e apaga a conta", async () => {
    stubFetch((u) => new Response("{}", { status: u.includes("evo.local") ? 500 : 404 }));
    const admin1 = provider.adminForTenant(await loadM(), env({ EVOLUTION_URL: "http://evo.local", EVOLUTION_API_KEY: "k" }))!;
    await expect(admin1.disconnect()).resolves.toBeUndefined();
    expect((await admin`select count(*)::int as n from whatsapp_meta_accounts where tenant_id = ${M}`)[0].n).toBe(0);
  });

  it("disconnect sem Evolution configurada: só a Meta e a conta", async () => {
    stubFetch();
    await provider.adminForTenant(await loadM(), env())!.disconnect();
    expect(sent.map((s) => `${s.method} ${s.url}`)).toEqual(["DELETE https://graph.facebook.com/v99.0/waba-M/subscribed_apps"]);
    expect((await admin`select count(*)::int as n from whatsapp_meta_accounts where tenant_id = ${M}`)[0].n).toBe(0);
  });

  it("limpeza dos 90 dias de um salão Meta chama o disconnect e deixa whatsapp_meta_accounts vazia", async () => {
    stubFetch();
    const prev = { ...process.env };
    process.env.WHATSAPP_META_ENABLED = "1";
    process.env.META_GRAPH_VERSION = "v99.0";
    try {
      await purge.purgeTenantData(M, { revokeGoogle: async () => {}, disconnect: provider.disconnectTenantWa }, new Date("2027-04-08T12:00:00Z"));
    } finally {
      process.env = prev;
    }
    expect(sent.some((s) => s.method === "DELETE" && s.url.endsWith("/waba-M/subscribed_apps"))).toBe(true);
    expect((await admin`select count(*)::int as n from whatsapp_meta_accounts where tenant_id = ${M}`)[0].n).toBe(0);
  });
});
