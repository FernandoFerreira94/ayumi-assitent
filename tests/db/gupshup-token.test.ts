// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MessagingTransientError } from "@/features/messaging/port";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;
const NOW = new Date("2027-04-08T12:00:00Z");
const MIN = 60_000;
const HOUR = 60 * MIN;
const TTL = 24 * HOUR - MIN;
const env = { GUPSHUP_PARTNER_TOKEN: "geral-falso" };

d("token do salão na Gupshup (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let mod: typeof import("@/features/messaging/gupshup-token");
  let writeToken: typeof import("@/features/google/token-crypto").writeToken;
  let readToken: typeof import("@/features/google/token-crypto").readToken;
  let T = "";

  const fake = (status = 200) =>
    vi.fn(async () => new Response(JSON.stringify({ status: "success", token: "sk_novo", id: "1" }), { status }));
  const get = (f: ReturnType<typeof fake>, e: Record<string, string> = env) =>
    mod.appToken(T, NOW, { fetchImpl: f as unknown as typeof fetch, env: e });
  const row = async () =>
    (await admin`select app_token, app_token_expires_at from whatsapp_gupshup_accounts where tenant_id = ${T}`)[0];
  const store = async (token: string, expiresAt: Date) =>
    admin`update whatsapp_gupshup_accounts set app_token = ${await writeToken(token)}, app_token_expires_at = ${expiresAt}
      where tenant_id = ${T}`;

  beforeAll(async () => {
    assertTestDatabase();
    process.env.BETTER_AUTH_SECRET = "segredo-de-teste-para-cifrar-0123456789";
    mod = await import("@/features/messaging/gupshup-token");
    ({ writeToken, readToken } = await import("@/features/google/token-crypto"));
    admin = postgres(url!, { max: 1, onnotice: () => {} });
  });
  beforeEach(async () => {
    await admin`truncate tenants cascade`;
    [{ id: T }] = await admin`insert into tenants (name, whatsapp_provider) values ('Studio Lia', 'gupshup') returning id`;
    await admin`insert into whatsapp_gupshup_accounts (tenant_id, app_id, phone_number_id, webhook_secret)
      values (${T}, 'app-1', '111111', 'enc')`;
  });
  afterAll(async () => {
    await admin`truncate tenants cascade`;
    await admin.end();
  });

  it("sem token geral ou sem conta: null, sem rede", async () => {
    const f = fake();
    expect(await get(f, {})).toBeNull();
    await admin`delete from whatsapp_gupshup_accounts where tenant_id = ${T}`;
    expect(await get(f)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it("com 3h de folga não chama a rede", async () => {
    await store("sk_atual", new Date(NOW.getTime() + 3 * HOUR));
    const f = fake();
    expect(await get(f)).toBe("sk_atual");
    expect(f).not.toHaveBeenCalled();
  });

  it("com 1h59 troca, com o token geral no cabeçalho, e grava cifrado", async () => {
    await store("sk_velho", new Date(NOW.getTime() + 2 * HOUR - MIN));
    const f = fake();
    expect(await get(f)).toBe("sk_novo");
    const [u, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(u).toBe("https://partner.gupshup.io/partner/app/app-1/token");
    expect(init.headers).toMatchObject({ Authorization: "Bearer geral-falso" });
    expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toEqual({
      name: `bubbly-${NOW.getTime()}`,
      expiry: String(NOW.getTime() + TTL),
    });
    const saved = await row();
    expect(saved.app_token).not.toContain("sk_novo");
    expect(await readToken(saved.app_token)).toBe("sk_novo");
    expect(saved.app_token_expires_at).toEqual(new Date(NOW.getTime() + TTL));
  });

  it("duas chamadas simultâneas fazem uma troca só e devolvem o mesmo token", async () => {
    const f = fake();
    expect(await Promise.all([get(f), get(f)])).toEqual(["sk_novo", "sk_novo"]);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("409 vira falha temporária com certeza de que nada saiu, e não grava nada", async () => {
    const e = await get(fake(409)).catch((x) => x);
    expect(e).toBeInstanceOf(MessagingTransientError);
    expect(e.notSent).toBe(true);
    expect((await row()).app_token).toBeNull();
  });

  it("dropAppToken: token de 9 min fica, de 11 min sai", async () => {
    await store("sk_atual", new Date(NOW.getTime() - 9 * MIN + TTL));
    await mod.dropAppToken(T, NOW);
    expect((await row()).app_token).not.toBeNull();
    await store("sk_atual", new Date(NOW.getTime() - 11 * MIN + TTL));
    await mod.dropAppToken(T, NOW);
    expect(await row()).toEqual({ app_token: null, app_token_expires_at: null });
  });
});
