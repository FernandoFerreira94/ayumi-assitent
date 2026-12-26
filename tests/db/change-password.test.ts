// @vitest-environment node
import { hashPassword } from "better-auth/crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sendEmail = vi.fn(async (mail: { to: string; subject: string }) => Boolean(mail));
vi.mock("@/lib/email", () => ({ sendEmail }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
  headers: async () => new Headers(),
}));

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

const OLD = "Senha-antiga-1";
const NEW = "Senha-nova-2";

d("troca de senha logado (Postgres real)", () => {
  let admin: ReturnType<typeof postgres>;
  let auth: typeof import("@/lib/auth").auth;
  let origin: string;
  const userId = "troca-senha-user";
  const email = "troca-senha@example.com";

  const call = (path: string, body: unknown, cookie?: string, extra: Record<string, string> = {}) =>
    auth.handler(
      new Request(`${origin}/api/auth${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin, ...(cookie && { cookie }), ...extra },
        body: JSON.stringify(body),
      }),
    );
  const cookieOf = (res: Response) =>
    res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
  const signIn = (password: string) => call("/sign-in/email", { email, password });
  const login = async () => cookieOf(await signIn(OLD));
  const sessions = async () =>
    (await admin`select token from session where "userId" = ${userId}`).map((r) => r.token as string);

  const tenants: string[] = [];
  const subscribe = async (...urls: string[]) => {
    const [{ id }] = await admin`insert into tenants (name) values ('Troca de senha') returning id`;
    tenants.push(id as string);
    for (const e of urls) {
      await admin`insert into push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth)
        values (${id}, ${userId}, ${e}, 'p', 'a')`;
    }
  };
  const endpoints = async () =>
    (await admin`select endpoint from push_subscriptions where user_id = ${userId}`).map((r) => r.endpoint as string);

  const otherUserId = "troca-senha-outra";
  /** Duas chaves da Siri (dois aparelhos), uma do widget, uma de leitura e a Siri de outra pessoa. Devolve as ligadas. */
  const keys = async () => {
    const [{ id }] = await admin`insert into tenants (name) values ('Troca de senha') returning id`;
    tenants.push(id as string);
    await admin`insert into "user" (id, name, email) values (${otherUserId}, 'Bia', 'outra-troca@example.com')
      on conflict (id) do nothing`;
    for (const [name, user, scope] of [
      ["siri-1", userId, "siri"],
      ["siri-2", userId, "siri"],
      ["widget", userId, "widget"],
      ["read", userId, "read"],
      ["siri-outra", otherUserId, "siri"],
    ]) {
      await admin`insert into api_tokens (tenant_id, user_id, name, scope, token_hash, last4)
        values (${id}, ${user!}, ${name!}, ${scope!}, ${`${id}-${name}`}, 'abcd')`;
    }
    return async () =>
      (await admin`select name from api_tokens where tenant_id = ${id} and revoked_at is null order by name`).map(
        (r) => r.name as string,
      );
  };
  const ALL_KEYS = ["read", "siri-1", "siri-2", "siri-outra", "widget"];
  const KEPT_KEYS = ["read", "siri-outra", "widget"];

  beforeAll(async () => {
    process.env.BETTER_AUTH_URL ||= "http://localhost:3100";
    process.env.BETTER_AUTH_SECRET ||= "test-secret-test-secret-test-secret";
    origin = process.env.BETTER_AUTH_URL;
    admin = postgres(url!);
    ({ auth } = await import("@/lib/auth"));
  });

  beforeEach(async () => {
    await admin`delete from "user" where id = ${userId}`;
    await admin`insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
      values (${userId}, 'Ana Lima', ${email}, true, now(), now())`;
    await admin`insert into account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
      values ('troca-senha-acc', ${userId}, 'credential', ${userId}, ${await hashPassword(OLD)}, now(), now())`;
    sendEmail.mockClear();
  });

  afterAll(async () => {
    await admin`delete from "user" where id in (${userId}, ${otherUserId})`;
    for (const id of tenants) await admin`delete from tenants where id = ${id}`;
    await admin.end();
  });

  it("recusa senha nova fraca e mantém a antiga", async () => {
    const cookie = await login();
    const res = await call("/change-password", { currentPassword: OLD, newPassword: "senhafraca" }, cookie);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "WEAK_PASSWORD" });
    expect((await signIn(OLD)).status).toBe(200);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("senha atual errada não muda nada nem manda e-mail", async () => {
    const cookie = await login();
    const res = await call("/change-password", { currentPassword: "Errada-123", newPassword: NEW }, cookie);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "INVALID_PASSWORD" });
    expect((await signIn(OLD)).status).toBe(200);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("troca, derruba os outros aparelhos (mesmo sem a tela pedir) e avisa por e-mail", async () => {
    const mine = await login();
    await login();
    const before = await sessions();
    expect(before).toHaveLength(2);

    const res = await call("/change-password", { currentPassword: OLD, newPassword: NEW }, mine);
    expect(res.status).toBe(200);
    const after = await sessions();
    expect(after).toHaveLength(1);
    expect(before).not.toContain(after[0]);
    expect(cookieOf(res)).toContain(after[0]!);
    await vi.waitFor(() => expect(sendEmail).toHaveBeenCalledTimes(1));
    expect(sendEmail.mock.calls[0]![0]).toMatchObject({ to: email, subject: "A senha da sua conta Bubbly mudou" });
    expect((await signIn(OLD)).status).toBe(401);
    expect((await signIn(NEW)).status).toBe(200);
  });

  it("para os avisos dos outros aparelhos e mantém os deste", async () => {
    await subscribe("https://push.test/senha-este", "https://push.test/senha-outro");
    const cookie = await login();
    const res = await call("/change-password", { currentPassword: OLD, newPassword: NEW }, cookie, {
      "x-push-endpoint": "https://push.test/senha-este",
    });
    expect(res.status).toBe(200);
    expect(await endpoints()).toEqual(["https://push.test/senha-este"]);
  });

  it("senha atual errada não mexe nos avisos", async () => {
    await subscribe("https://push.test/senha-outro");
    const cookie = await login();
    await call("/change-password", { currentPassword: "Errada-123", newPassword: NEW }, cookie);
    expect(await endpoints()).toHaveLength(1);
  });

  it("nova senha pelo link do e-mail para os avisos de todos os aparelhos", async () => {
    await subscribe("https://push.test/senha-a", "https://push.test/senha-b");
    const token = "tokendetrocadesenha1234";
    await admin`insert into verification (id, identifier, value, "expiresAt", "createdAt", "updatedAt")
      values (${token}, ${"reset-password:" + token}, ${userId}, now() + interval '30 minutes', now(), now())`;
    const res = await call("/reset-password", { token, newPassword: NEW });
    expect(res.status).toBe(200);
    expect(await endpoints()).toEqual([]);
  });

  it("desliga as chaves da Siri da pessoa e mantém widget, leitura e as de outra pessoa", async () => {
    const active = await keys();
    const cookie = await login();
    const res = await call("/change-password", { currentPassword: OLD, newPassword: NEW }, cookie);
    expect(res.status).toBe(200);
    expect(await active()).toEqual(KEPT_KEYS);
  });

  it("senha atual errada não mexe nas chaves da Siri", async () => {
    const active = await keys();
    const cookie = await login();
    await call("/change-password", { currentPassword: "Errada-123", newPassword: NEW }, cookie);
    expect(await active()).toEqual(ALL_KEYS);
  });

  it("nova senha pelo link do e-mail também desliga as chaves da Siri", async () => {
    const active = await keys();
    const token = "tokendechavedasiri12345";
    await admin`insert into verification (id, identifier, value, "expiresAt", "createdAt", "updatedAt")
      values (${token}, ${"reset-password:" + token}, ${userId}, now() + interval '30 minutes', now(), now())`;
    expect((await call("/reset-password", { token, newPassword: NEW })).status).toBe(200);
    expect(await active()).toEqual(KEPT_KEYS);
  });

  it("falha no e-mail de aviso não desfaz a troca", async () => {
    const cookie = await login();
    sendEmail.mockRejectedValueOnce(new Error("offline"));
    const res = await call("/change-password", { currentPassword: OLD, newPassword: NEW }, cookie);
    expect(res.status).toBe(200);
    expect((await signIn(NEW)).status).toBe(200);
  });
});
