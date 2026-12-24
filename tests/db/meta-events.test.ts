// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const UTILITY = [
  "lembrete", "agendamento_confirmado", "remarcacao", "cancelamento", "cobranca",
  "link_vencido", "pacote", "pagamento_recebido", "preco_alterado",
];

d("eventos da Meta e conferência do worker (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let events: typeof import("@/features/messaging/meta-events");
  let sync: typeof import("@/features/messaging/meta-sync");
  let inbound: typeof import("@/features/messaging/inbound");
  let writeToken: typeof import("@/features/google/token-crypto").writeToken;
  let T: string;
  let pushed: { title: string; url: string; body: string }[];
  const push = { send: async (_s: unknown, p: { title: string; url: string; body: string }) => void pushed.push(p) };

  const clean = async () => {
    await admin`truncate tenants cascade`;
    await admin`delete from "user" where id like 'u-%'`;
  };
  const account = async () => (await admin`select * from whatsapp_meta_accounts where tenant_id = ${T}`)[0];
  const tpl = (key: string, status: string) =>
    admin`insert into whatsapp_meta_templates (tenant_id, key, status, category) values (${T}, ${key}, ${status}, 'UTILITY')`;
  const template = (name: string, status: string) =>
    events.applyMetaEvents([{ wabaId: "waba-1", type: "template", name, status, category: null, reason: null }], push);

  beforeAll(async () => {
    assertTestDatabase();
    process.env.BETTER_AUTH_SECRET = "segredo-de-teste-para-cifrar-0123456789";
    events = await import("@/features/messaging/meta-events");
    sync = await import("@/features/messaging/meta-sync");
    inbound = await import("@/features/messaging/inbound");
    ({ writeToken } = await import("@/features/google/token-crypto"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
  });
  beforeEach(async () => {
    pushed = [];
    vi.stubEnv("ADMIN_USER_IDS", "");
    vi.stubEnv("META_GRAPH_VERSION", "v99.0");
    await clean();
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_provider) values ('Studio Lia', 'meta') returning id`;
    await admin`insert into "user" (id, name, email) values ('u-1', 'Lia', 'lia@teste.local')`;
    await admin`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth)
      values (${T}, 'u-1', 'https://push.teste/1', 'k', 'a')`;
    await admin`insert into whatsapp_meta_accounts (tenant_id, waba_id, phone_number_id, access_token, connected_at)
      values (${T}, 'waba-1', '111111', ${await writeToken("EAAFAKE")}, now())`;
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await clean();
    await admin.end();
  });

  it("eco do app: grava na conversa, não abre a janela, não duplica e ignora quem não é cliente", async () => {
    const [{ id: client }] = await admin`insert into clients (tenant_id, name, phone_e164) values (${T}, 'Bia', '+5511933334444') returning id`;
    const echo = (externalId: string, phoneDigits: string) =>
      inbound.handleInbound(
        { tenantId: T, externalId, fromMe: true, phoneDigits, text: "já te respondo" },
        { portFor: async () => null, push: null } as unknown as Parameters<typeof inbound.handleInbound>[1],
      );
    await echo("wamid.eco", "5511933334444");
    await echo("wamid.eco", "5511933334444");
    await echo("wamid.outro", "5511900000000");
    const rows = await admin`select client_id, direction, kind from messages where tenant_id = ${T}`;
    expect(rows).toEqual([{ client_id: client, direction: "out", kind: "phone" }]);
  });

  it("modelo aprovado atualiza a linha; sem prefixo ou conta desconhecida são ignorados", async () => {
    await tpl("lembrete", "PENDING");
    await template("bubbly_lembrete", "APPROVED");
    await template("promocao_da_dona", "APPROVED");
    await events.applyMetaEvents(
      [{ wabaId: "outra", type: "template", name: "bubbly_cobranca", status: "APPROVED", category: null, reason: null }],
      push,
    );
    expect(await admin`select key, status from whatsapp_meta_templates`).toEqual([{ key: "lembrete", status: "APPROVED" }]);
  });

  it("com os 9 de utilidade decididos sai um push só", async () => {
    for (const k of UTILITY.slice(1)) await tpl(k, "APPROVED");
    await tpl("lembrete", "PENDING");
    await template("bubbly_lembrete", "APPROVED");
    await template("bubbly_lembrete", "APPROVED");
    expect(pushed.map((p) => [p.title, p.url])).toEqual([["A Meta terminou de analisar seus avisos", "/ajustes/whatsapp"]]);
  });

  it("recusa avisa o dono do produto uma vez, sem o nome do salão", async () => {
    vi.stubEnv("ADMIN_USER_IDS", "u-1");
    await template("bubbly_cobranca", "REJECTED");
    await template("bubbly_cobranca", "REJECTED");
    expect(pushed).toHaveLength(1);
    expect(pushed[0].body).toContain("bubbly_cobranca");
    expect(pushed[0].body).not.toContain("Lia");
  });

  it("removido grava a queda e avisa uma vez; reconectado limpa", async () => {
    const removed = () => events.applyMetaEvents([{ wabaId: "waba-1", type: "removed", reason: "PRIMARY_INACTIVITY" }], push);
    await removed();
    await removed();
    expect((await account()).disconnect_reason).toBe("PRIMARY_INACTIVITY");
    expect(pushed.map((p) => p.title)).toEqual(["O WhatsApp parou de enviar avisos"]);
    await events.applyMetaEvents([{ wabaId: "waba-1", type: "reconnected" }], push);
    expect(await account()).toMatchObject({ disconnected_at: null, disconnect_reason: null });
  });

  it("Gupshup: queda e volta mexem só na conta da Gupshup", async () => {
    await admin`update tenants set whatsapp_provider = 'gupshup' where id = ${T}`;
    await admin`insert into whatsapp_gupshup_accounts (tenant_id, app_id, waba_id, phone_number_id, webhook_secret)
      values (${T}, 'app-1', 'waba-1', '333333', 'enc')`;
    const gupshup = async () => (await admin`select * from whatsapp_gupshup_accounts where tenant_id = ${T}`)[0];
    await events.applyMetaEvents([{ wabaId: "waba-1", type: "removed", reason: "X" }], push, "gupshup");
    expect((await gupshup()).disconnect_reason).toBe("X");
    expect((await account()).disconnected_at).toBeNull();
    await events.applyMetaEvents([{ wabaId: "waba-1", type: "reconnected" }], push, "gupshup");
    expect(await gupshup()).toMatchObject({ disconnected_at: null, disconnect_reason: null });
  });

  const graph = (fail?: (path: string) => Response | null) => {
    const calls: string[] = [];
    const f = vi.fn(async (u: string, init?: RequestInit) => {
      const path = new URL(String(u)).pathname.replace("/v99.0", "");
      calls.push(`${init?.method ?? "GET"} ${path}`);
      return (
        fail?.(path) ??
        (path.endsWith("/message_templates")
          ? json({ status: "PENDING", category: "UTILITY", data: [] })
          : json({ quality_rating: "YELLOW", is_on_biz_app: true, success: true }))
      );
    }) as unknown as typeof fetch;
    return { f, calls };
  };

  it("conferência: atualiza qualidade, cria o que falta e pede os dados do app nas primeiras 24h", async () => {
    const { f, calls } = graph();
    expect(await sync.runMetaSync(push, new Date(), f)).toEqual({ checked: 1, failed: 0 });
    expect((await account()).quality).toBe("YELLOW");
    expect(calls.filter((c) => c === "POST /waba-1/message_templates")).toHaveLength(10);
    expect(calls.filter((c) => c === "POST /111111/smb_app_data")).toHaveLength(2);
    expect((await account()).app_synced_at).not.toBeNull();
  });

  it("conferência: depois de 24h não pede os dados do app; conta caída é pulada", async () => {
    const late = graph();
    await sync.runMetaSync(push, new Date(Date.now() + 25 * 3_600_000), late.f);
    expect(late.calls.some((c) => c.includes("smb_app_data"))).toBe(false);
    await admin`update whatsapp_meta_accounts set disconnected_at = now()`;
    expect(await sync.runMetaSync(push, new Date(), graph().f)).toEqual({ checked: 0, failed: 0 });
  });

  it("conferência: token recusado marca a queda e o salão seguinte continua", async () => {
    const [{ id: other }] = await admin`insert into tenants (name, whatsapp_provider) values ('Outro', 'meta') returning id`;
    await admin`insert into whatsapp_meta_accounts (tenant_id, waba_id, phone_number_id, access_token)
      values (${other}, 'waba-2', '222222', ${await writeToken("EAAOUTRO")})`;
    const { f } = graph((path) => (path === "/111111" ? json({ error: { code: 190 } }, 401) : null));
    expect(await sync.runMetaSync(push, new Date(), f)).toEqual({ checked: 2, failed: 1 });
    expect((await account()).disconnected_at).not.toBeNull();
    const [o] = await admin`select disconnected_at, quality from whatsapp_meta_accounts where tenant_id = ${other}`;
    expect(o).toEqual({ disconnected_at: null, quality: "YELLOW" });
  });
});
