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

  const call = (path: string, body: unknown, cookie?: string) =>
    auth.handler(
      new Request(`${origin}/api/auth${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin, ...(cookie && { cookie }) },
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
    await admin`delete from "user" where id = ${userId}`;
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

  it("falha no e-mail de aviso não desfaz a troca", async () => {
    const cookie = await login();
    sendEmail.mockRejectedValueOnce(new Error("offline"));
    const res = await call("/change-password", { currentPassword: OLD, newPassword: NEW }, cookie);
    expect(res.status).toBe(200);
    expect((await signIn(NEW)).status).toBe(200);
  });
});
