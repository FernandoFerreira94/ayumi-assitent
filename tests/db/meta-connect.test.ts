// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const ENV = { META_GRAPH_VERSION: "v99.0", META_APP_ID: "app-1", META_APP_SECRET: "segredo-app" };

d("conectar o número oficial (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let mc: typeof import("@/features/whatsapp/meta-connect");
  let readToken: typeof import("@/features/google/token-crypto").readToken;
  let T: string;
  let calls: { method: string; path: string; body: string }[];

  type Phone = { id: string; display_phone_number: string; verified_name: string; quality_rating: string; is_on_biz_app: boolean };
  const phone = (extra: Partial<Phone> = {}): Phone => ({
    id: "111111",
    display_phone_number: "+55 11 93333-4444",
    verified_name: "Studio Lia",
    quality_rating: "GREEN",
    is_on_biz_app: true,
    ...extra,
  });
  const fake = (opts: { phones?: Phone[]; fail?: (path: string) => boolean } = {}) =>
    vi.fn(async (u: string, init?: RequestInit) => {
      const path = new URL(String(u)).pathname.replace("/v99.0", "");
      calls.push({ method: init?.method ?? "GET", path, body: String(init?.body ?? "") });
      if (opts.fail?.(path)) return json({ error: { code: 100 } }, 403);
      if (path === "/oauth/access_token") return json({ access_token: "EAANOVO" });
      if (path.endsWith("/phone_numbers")) return json({ data: opts.phones ?? [phone()] });
      if (path.endsWith("/message_templates")) return json({ status: "PENDING", category: "UTILITY", data: [] });
      return json({ success: true });
    }) as unknown as typeof fetch;

  const connect = (fetchImpl: typeof fetch) => mc.connectMeta(T, { code: "abc", wabaId: "222222" }, { fetchImpl, env: ENV });
  const account = async () => (await admin`select * from whatsapp_meta_accounts where tenant_id = ${T}`)[0];
  const tenant = async () => (await admin`select whatsapp_provider, birthday_auto_send from tenants where id = ${T}`)[0];
  const clean = () => admin`truncate tenants cascade`;

  beforeAll(async () => {
    assertTestDatabase();
    process.env.BETTER_AUTH_SECRET = "segredo-de-teste-para-cifrar-0123456789";
    mc = await import("@/features/whatsapp/meta-connect");
    ({ readToken } = await import("@/features/google/token-crypto"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
  });
  beforeEach(async () => {
    calls = [];
    await clean();
    [{ id: T }] = await admin`insert into tenants (name, birthday_auto_send) values ('Studio Lia', true) returning id`;
  });
  afterAll(async () => {
    await clean();
    await admin.end();
  });

  it("número no app: não registra, cifra o token e desliga o aniversário de quem vinha do QR code", async () => {
    expect(await connect(fake())).toBe("ok");
    expect(calls.some((c) => c.path.endsWith("/register"))).toBe(false);
    expect(calls.filter((c) => c.path.endsWith("/smb_app_data"))).toHaveLength(2);
    const a = await account();
    expect(a).toMatchObject({ waba_id: "222222", phone_number_id: "111111", verified_name: "Studio Lia", quality: "GREEN", register_pin: null });
    expect(a.access_token).not.toContain("EAANOVO");
    expect(await readToken(a.access_token)).toBe("EAANOVO");
    expect(a.app_synced_at).not.toBeNull();
    expect(await tenant()).toEqual({ whatsapp_provider: "meta", birthday_auto_send: false });
  });

  it("número fora do app: registra com PIN e guarda cifrado", async () => {
    expect(await connect(fake({ phones: [phone({ is_on_biz_app: false })] }))).toBe("ok");
    const reg = calls.find((c) => c.path === "/111111/register")!;
    const pin = JSON.parse(reg.body).pin;
    expect(pin).toMatch(/^\d{6}$/);
    expect(await readToken((await account()).register_pin)).toBe(pin);
    expect(calls.some((c) => c.path.endsWith("/smb_app_data"))).toBe(false);
  });

  it("waba que o token não lê: not_finished e nada gravado", async () => {
    expect(await connect(fake({ fail: (p) => p === "/222222/phone_numbers" }))).toBe("not_finished");
    expect(await account()).toBeUndefined();
    expect((await tenant()).whatsapp_provider).toBe("evolution");
  });

  it("número de outro salão: recusa e o outro fica intacto", async () => {
    const [{ id: other }] = await admin`insert into tenants (name, whatsapp_provider) values ('Outro', 'meta') returning id`;
    await admin`insert into whatsapp_meta_accounts (tenant_id, waba_id, phone_number_id, access_token) values (${other}, 'w', '111111', 'x')`;
    expect(await connect(fake())).toBe("number_in_use");
    expect(await account()).toBeUndefined();
    const [o] = await admin`select access_token from whatsapp_meta_accounts where tenant_id = ${other}`;
    expect(o.access_token).toBe("x");
  });

  it("falha depois de conectar não derruba a conexão", async () => {
    expect(await connect(fake({ fail: (p) => p.endsWith("/smb_app_data") || p.endsWith("/message_templates") }))).toBe("ok");
    expect((await account()).app_synced_at).toBeNull();
  });

  it("reconectar mantém o aniversário ligado e limpa a queda", async () => {
    await connect(fake());
    await admin`update tenants set birthday_auto_send = true where id = ${T}`;
    await admin`update whatsapp_meta_accounts set disconnected_at = now(), disconnect_reason = 'x' where tenant_id = ${T}`;
    expect(await connect(fake())).toBe("ok");
    expect((await tenant()).birthday_auto_send).toBe(true);
    expect((await account()).disconnected_at).toBeNull();
  });
});
