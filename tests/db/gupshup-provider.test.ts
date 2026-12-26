// @vitest-environment node
import { and, eq } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const HOUR = 3_600_000;
const PHONE = "+5511999990001";
const API = "https://partner.gupshup.io/partner/app/app-1";

const ENV: Record<string, string | undefined> = {
  BETTER_AUTH_SECRET: "segredo-de-teste-para-cifrar-0123456789",
  BILLING_ENABLED: "true",
  WHATSAPP_GUPSHUP_ENABLED: "1",
  GUPSHUP_PARTNER_TOKEN: "geral-falso",
  // Sem Evolution: salão da Gupshup não pode depender dela
  EVOLUTION_URL: undefined,
  EVOLUTION_API_KEY: undefined,
};
const setEnv = (key: string, value: string | undefined) => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

d("provedor da Gupshup (Postgres real, fetch falso)", () => {
  let admin: ReturnType<typeof postgres>;
  let db: typeof import("@/db/client");
  let schema: typeof import("@/db/schema");
  let provider: typeof import("@/features/messaging/provider");
  let loadHandoff: typeof import("@/features/messaging/window").loadHandoff;
  let dbToolDeps: typeof import("@/features/suporte-ia/store").dbToolDeps;
  let dbFindingsDeps: typeof import("@/features/chamados/agente/findings").dbFindingsDeps;
  let writeToken: typeof import("@/features/google/token-crypto").writeToken;
  const before = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
  const fetchFake = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();

  beforeAll(async () => {
    assertTestDatabase();
    for (const [k, v] of Object.entries(ENV)) setEnv(k, v);
    db = await import("@/db/client");
    schema = await import("@/db/schema");
    provider = await import("@/features/messaging/provider");
    ({ loadHandoff } = await import("@/features/messaging/window"));
    ({ dbToolDeps } = await import("@/features/suporte-ia/store"));
    ({ dbFindingsDeps } = await import("@/features/chamados/agente/findings"));
    ({ writeToken } = await import("@/features/google/token-crypto"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
  }, 30_000);
  beforeEach(async () => {
    // Chamada não prevista falha aqui: nenhum teste chega à rede
    fetchFake.mockReset().mockRejectedValue(new Error("rede proibida no teste"));
    vi.stubGlobal("fetch", fetchFake);
    await admin`truncate tenants cascade`;
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    for (const [k, v] of Object.entries(before)) setEnv(k, v);
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  type Account = { connected?: boolean; disconnected?: boolean; storedToken?: boolean };

  const tenant = async () => {
    const [{ id }] = await admin`insert into tenants (name, plan, whatsapp_provider)
      values ('Studio Lia', 'empresa', 'gupshup') returning id`;
    await admin`insert into billing_subscriptions (tenant_id, plan_id, interval, status, amount_cents)
      values (${id}, 'empresa_2_3', 'month', 'active', 9990)`;
    return id as string;
  };
  const salon = async ({ connected = true, disconnected = false, storedToken = true }: Account = {}) => {
    const id = await tenant();
    const token = storedToken ? await writeToken("sk_app") : null;
    const expires = storedToken ? new Date(Date.now() + 20 * HOUR) : null;
    await admin`insert into whatsapp_gupshup_accounts
      (tenant_id, app_id, phone_number_id, webhook_secret, app_token, app_token_expires_at, connected_at, disconnected_at)
      values (${id}, 'app-1', '111111', 'enc', ${token}, ${expires},
        ${connected ? new Date() : null}, ${disconnected ? new Date() : null})`;
    return id;
  };
  const inbound = async (tenantId: string, hoursAgo: number) => {
    const [{ id }] = await admin`insert into clients (tenant_id, name, phone_e164)
      values (${tenantId}, 'Bia', ${PHONE}) returning id`;
    await admin`insert into messages (tenant_id, client_id, direction, kind, body, created_at)
      values (${tenantId}, ${id}, 'in', 'client', 'oi', ${new Date(Date.now() - hoursAgo * HOUR)})`;
    return id as string;
  };
  const load = async (tenantId: string) => (await provider.loadWaTenant(db.getDb(), tenantId))!;
  const account = async (tenantId: string) =>
    (
      await admin`select app_id, app_token, app_token_expires_at, disconnected_at, disconnect_reason
        from whatsapp_gupshup_accounts where tenant_id = ${tenantId}`
    )[0];
  const usage = (tenantId: string) =>
    admin`select kind, units, status, external_id from wa_usage where tenant_id = ${tenantId}`;
  const calls = () => fetchFake.mock.calls.map(([u, init]) => `${init?.method} ${u}`);
  const connectedBySql = async (tenantId: string) => {
    const rows = await db
      .getDb()
      .select({ id: schema.tenants.id })
      .from(schema.tenants)
      .where(and(eq(schema.tenants.id, tenantId), provider.waConnectedSql));
    return rows.length === 1;
  };

  it("janela aberta: o texto vai para o envio v3 e o saldo fica 'sent' com o id deles", async () => {
    const t = await salon();
    await inbound(t, 1);
    fetchFake.mockResolvedValue(json({ messages: [{ id: "gs-1" }] }));

    const port = (await provider.messagingForTenant(await load(t)))!;
    expect(await port.sendText(PHONE, "Oi, Bia")).toEqual({ id: "gs-1" });

    expect(calls()).toEqual([`POST ${API}/v3/message`]);
    expect(JSON.parse(String(fetchFake.mock.calls[0][1]?.body))).toMatchObject({
      to: "5511999990001",
      type: "text",
      text: { body: "Oi, Bia" },
    });
    expect(await usage(t)).toEqual([{ kind: "notice", units: 1, status: "sent", external_id: "gs-1" }]);
  });

  it("resposta 2xx com código 1003: falha temporária 'wallet_empty' sem envio e a reserva é devolvida", async () => {
    const t = await salon();
    await inbound(t, 1);
    fetchFake.mockResolvedValue(json({ status: "error", code: 1003 }));
    const { MessagingTransientError } = await import("@/features/messaging/port");

    const port = (await provider.messagingForTenant(await load(t)))!;
    const error = await port.sendText(PHONE, "Oi, Bia").catch((e) => e);

    expect(error).toBeInstanceOf(MessagingTransientError);
    expect(error).toMatchObject({ message: "wallet_empty", notSent: true });
    expect(await usage(t)).toEqual([{ kind: "notice", units: 1, status: "released", external_id: null }]);
  });

  it.each([
    ["conectado", { connected: true }, true],
    ["desconectado", { connected: true, disconnected: true }, false],
    ["sem connected_at", { connected: false }, false],
    ["sem linha de conta", null, false],
  ] as const)("salão %s: função, consulta e porta dizem o mesmo", async (_, setup, expected) => {
    const t = setup ? await salon(setup) : await tenant();
    const wa = await load(t);

    expect(provider.isWhatsAppConnected(wa)).toBe(expected);
    expect(await connectedBySql(t)).toBe(expected);
    expect((await provider.messagingForTenant(wa)) !== null).toBe(expected);
    // Chave geral desligada: sem porta, conectado ou não
    expect(await provider.messagingForTenant(wa, { ...process.env, WHATSAPP_GUPSHUP_ENABLED: "0" })).toBeNull();
  });

  it("desconectar com 401: grava OWNER, apaga o token, mantém o app_id e não chama deregister", async () => {
    const t = await salon();
    fetchFake.mockResolvedValue(json({ status: "error" }, 401));

    await provider.adminForTenant(await load(t))!.disconnect();

    expect(calls()).toEqual([`DELETE ${API}/subscription`]);
    expect(await account(t)).toEqual({
      app_id: "app-1",
      app_token: null,
      app_token_expires_at: null,
      disconnected_at: expect.any(Date),
      disconnect_reason: "OWNER",
    });
  });

  it.each([
    ["no cancelamento da inscrição", true, `DELETE ${API}/subscription`],
    ["no pedido do token", false, `POST ${API}/token`],
  ])("desconectar com 500 %s: lança e o salão segue conectado", async (_, storedToken, call) => {
    const t = await salon({ storedToken });
    fetchFake.mockResolvedValue(json({ status: "error" }, 500));
    const { WhatsAppAdminError } = await import("@/features/messaging/evolution-admin");

    await expect(provider.adminForTenant(await load(t))!.disconnect()).rejects.toBeInstanceOf(WhatsAppAdminError);

    expect(calls()).toEqual([call]);
    expect(await account(t)).toMatchObject({ disconnected_at: null, disconnect_reason: null });
    expect(await connectedBySql(t)).toBe(true);
  });

  it.each([
    [25, { phoneDigits: "5511999990001", everWrote: true }],
    [1, null],
  ])("conversa com a última mensagem da cliente há %ih: handoff pelo app só com a janela fechada", async (hours, expected) => {
    const t = await salon();
    const client = await inbound(t, hours);

    expect(await db.withTenant(t, (tx) => loadHandoff(tx, t, client, new Date()))).toEqual(expected);
  });

  it("depois de desconectar, o suporte e a conferência do chamado veem o WhatsApp caído", async () => {
    const t = await salon();
    expect((await dbToolDeps().account(t)).whatsappConnected).toBe(true);
    fetchFake.mockResolvedValue(json({ status: "success" }));

    await provider.adminForTenant(await load(t))!.disconnect();

    expect((await dbToolDeps().account(t)).whatsappConnected).toBe(false);
    expect(await dbFindingsDeps().waState(t)).toBe("close");
  });
});
