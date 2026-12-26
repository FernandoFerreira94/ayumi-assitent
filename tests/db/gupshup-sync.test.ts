// @vitest-environment node
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const HOUR = 3_600_000;

const ENV: Record<string, string | undefined> = {
  BETTER_AUTH_SECRET: "segredo-de-teste-para-cifrar-0123456789",
  WHATSAPP_GUPSHUP_ENABLED: "1",
  GUPSHUP_PARTNER_TOKEN: "geral-falso",
};
const setEnv = (key: string, value: string | undefined) => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

type Reply = (path: string, method: string) => Response | undefined;

d("conferência da Gupshup (Postgres real, fetch falso)", () => {
  let admin: ReturnType<typeof postgres>;
  let sync: typeof import("@/features/messaging/gupshup-sync");
  let writeToken: typeof import("@/features/google/token-crypto").writeToken;
  const before = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
  const fetchFake = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
  const fake = () => fetchFake as unknown as typeof fetch;

  /** Respostas normais da Gupshup; `override` troca só o que o teste quer. */
  const reply = (override: Reply = () => undefined) =>
    fetchFake.mockImplementation(async (input, init) => {
      const path = new URL(input).pathname.replace("/partner/app/", "");
      const method = init?.method ?? "GET";
      const custom = override(path, method);
      if (custom) return custom;
      if (path.endsWith("/waba/info")) return json({ status: "success", wabaInfo: { phoneQuality: "GREEN", accountStatus: "ACTIVE" } });
      if (path.endsWith("/templates")) return json({ status: "success", template: { status: "PENDING" } });
      if (path.endsWith("/template/list")) return json({ status: "success", templates: [] });
      if (path.endsWith("/wallet/balance")) return json({ status: "success", walletResponse: { currentBalance: 42.5 } });
      throw new Error("chamada não prevista no teste");
    });

  beforeAll(async () => {
    assertTestDatabase();
    for (const [k, v] of Object.entries(ENV)) setEnv(k, v);
    sync = await import("@/features/messaging/gupshup-sync");
    ({ writeToken } = await import("@/features/google/token-crypto"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
  }, 30_000);
  beforeEach(async () => {
    fetchFake.mockReset().mockRejectedValue(new Error("rede proibida no teste"));
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    await admin`truncate tenants cascade`;
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    for (const [k, v] of Object.entries(before)) setEnv(k, v);
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  type Salon = { connected?: boolean; disconnected?: boolean; provider?: string; storedToken?: boolean };

  /** `n` = 1, 2...: app `app-n`, conectado nessa ordem. */
  const salon = async (n: number, { connected = true, disconnected = false, provider = "gupshup", storedToken = true }: Salon = {}) => {
    const [{ id }] = await admin`insert into tenants (name, plan, whatsapp_provider)
      values ('Studio Lia', 'empresa', ${provider}) returning id`;
    const token = storedToken ? await writeToken(`sk_app_${n}`) : null;
    const expires = storedToken ? new Date(Date.now() + 20 * HOUR) : null;
    await admin`insert into whatsapp_gupshup_accounts
      (tenant_id, app_id, phone_number_id, webhook_secret, app_token, app_token_expires_at, connected_at, disconnected_at)
      values (${id}, ${`app-${n}`}, ${`11111${n}`}, 'enc', ${token}, ${expires},
        ${connected ? new Date(Date.UTC(2026, 0, n)) : null}, ${disconnected ? new Date() : null})`;
    return id as string;
  };
  const account = async (tenantId: string) =>
    (
      await admin`select quality, app_token, disconnected_at, disconnect_reason, templates_synced_at, templates_notified_at
        from whatsapp_gupshup_accounts where tenant_id = ${tenantId}`
    )[0];
  const called = () => fetchFake.mock.calls.map(([u, init]) => `${init?.method} ${new URL(u).pathname.replace("/partner/app/", "")}`);
  const run = () => sync.runGupshupSync(null, new Date(), fake());

  it("salão conectado: grava a qualidade, cria os modelos que faltam e lê o estado", async () => {
    const t = await salon(1);
    reply();

    expect(await run()).toEqual({ checked: 1, failed: 0 });

    expect(called()[0]).toBe("GET app-1/waba/info");
    expect(called()).toContain("POST app-1/templates");
    expect(called().at(-1)).toBe("GET app-1/template/list");
    expect(await account(t)).toMatchObject({ quality: "GREEN", disconnected_at: null, templates_synced_at: expect.any(Date) });
  });

  it("modelos já decididos: marca o aviso de análise terminada", async () => {
    const t = await salon(1);
    const { TEMPLATES, templateName } = await import("@/features/messaging/templates");
    const templates = (Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[]).map((k) => ({
      elementName: templateName(k),
      languageCode: "pt_BR",
      status: "APPROVED",
      category: TEMPLATES[k].category,
    }));
    reply((path) => (path.endsWith("/template/list") ? json({ templates }) : undefined));
    const push = { send: vi.fn() };

    await sync.runGupshupSync(push, new Date(), fake());

    expect(await account(t)).toMatchObject({ templates_notified_at: expect.any(Date) });
  });

  it("o primeiro salão com erro 500 não impede a conferência do segundo", async () => {
    const first = await salon(1);
    const second = await salon(2);
    reply((path) => (path.startsWith("app-1/") ? json({ status: "error" }, 500) : undefined));

    expect(await run()).toEqual({ checked: 2, failed: 1 });

    expect(await account(first)).toMatchObject({ quality: null, templates_synced_at: null, disconnected_at: null });
    expect(await account(second)).toMatchObject({ quality: "GREEN", templates_synced_at: expect.any(Date) });
  });

  it("o log da falha leva o salão e o motivo, sem nome nem telefone", async () => {
    const t = await salon(1, { storedToken: false });
    reply();
    setEnv("GUPSHUP_PARTNER_TOKEN", undefined);
    try {
      expect(await run()).toEqual({ checked: 1, failed: 1 });
    } finally {
      setEnv("GUPSHUP_PARTNER_TOKEN", ENV.GUPSHUP_PARTNER_TOKEN);
    }
    const lines = vi.mocked(console.log).mock.calls.map((c) => String(c[0]));
    const line = lines.find((l) => l.includes("gupshup_sync_failed"))!;
    expect(line).toContain(t);
    expect(line).toContain("gupshup_no_token");
    expect(line).not.toContain("Studio Lia");
  });

  it("401: descarta o token do app e não desconecta", async () => {
    const t = await salon(1);
    reply(() => json({ status: "error" }, 401));

    expect(await run()).toEqual({ checked: 1, failed: 1 });

    expect(await account(t)).toMatchObject({ app_token: null, disconnected_at: null, disconnect_reason: null });
  });

  it("falha ao pedir o token do app conta como erro e não desconecta", async () => {
    const t = await salon(1, { storedToken: false });
    const other = await salon(2);
    reply((path) => (path === "app-1/token" ? json({ status: "error" }, 403) : undefined));

    expect(await run()).toEqual({ checked: 2, failed: 1 });

    expect(await account(t)).toMatchObject({ disconnected_at: null });
    expect(await account(other)).toMatchObject({ quality: "GREEN" });
  });

  it("conta banida: marca desconectado e não mexe nos modelos", async () => {
    const t = await salon(1);
    reply((path) => (path.endsWith("/waba/info") ? json({ wabaInfo: { accountStatus: "BANNED" } }) : undefined));

    expect(await run()).toEqual({ checked: 1, failed: 0 });

    expect(called()).toEqual(["GET app-1/waba/info"]);
    expect(await account(t)).toMatchObject({ disconnected_at: expect.any(Date), disconnect_reason: "BANNED" });
  });

  it("só confere salão da Gupshup com a ligação de pé", async () => {
    await salon(1, { connected: false });
    await salon(2, { disconnected: true });
    await salon(3, { provider: "evolution" });
    reply();

    expect(await run()).toEqual({ checked: 0, failed: 0 });
    expect(await sync.gupshupWalletBalance(new Date(), fake())).toBeNull();
    expect(called()).toEqual([]);
  });

  it("chave desligada: não confere nem lê a carteira", async () => {
    await salon(1);
    reply();
    setEnv("WHATSAPP_GUPSHUP_ENABLED", "0");
    try {
      expect(await run()).toEqual({ checked: 0, failed: 0 });
      expect(await sync.gupshupWalletBalance(new Date(), fake())).toBeNull();
    } finally {
      setEnv("WHATSAPP_GUPSHUP_ENABLED", "1");
    }
    expect(called()).toEqual([]);
  });

  it.each([
    [42.5, 42.5],
    ["19.99", 19.99],
    [null, null],
    ["", null],
    ["abc", null],
  ])("saldo da carteira %j vira %j, pelo primeiro salão conectado", async (currentBalance, expected) => {
    await salon(1);
    await salon(2);
    reply((path) => (path.endsWith("/wallet/balance") ? json({ walletResponse: { currentBalance } }) : undefined));

    expect(await sync.gupshupWalletBalance(new Date(), fake())).toBe(expected);
    expect(called()).toEqual(["GET app-1/wallet/balance"]);
  });

  it("saldo com 401: descarta o token e repassa o erro", async () => {
    const t = await salon(1);
    reply(() => json({ status: "error" }, 401));

    await expect(sync.gupshupWalletBalance(new Date(), fake())).rejects.toMatchObject({ status: 401 });

    expect(await account(t)).toMatchObject({ app_token: null, disconnected_at: null });
  });
});
