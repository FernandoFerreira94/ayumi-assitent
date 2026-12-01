// @vitest-environment node
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../db-guard";

const url = process.env.DATABASE_URL;
const d = url ? describe : describe.skip;

// Cadastro por e-mail e senha com o Better Auth de verdade (Postgres local _test). Sem RESEND_API_KEY o e-mail só
// vai para o console.
const EMAIL = "cadastro@t.test";
const FORA = "fora-da-lista@t.test";
const PASS = "Senha-forte-123!";

d("cadastro por e-mail e senha (Postgres real)", () => {
  let db: ReturnType<typeof postgres>;
  let auth: typeof import("@/lib/auth").auth;

  beforeAll(async () => {
    assertTestDatabase();
    process.env.BETTER_AUTH_SECRET ||= "segredo-de-teste-com-mais-de-32-caracteres!!";
    process.env.BETTER_AUTH_URL ||= "http://localhost:3000";
    process.env.ALLOWED_EMAILS = EMAIL;
    process.env.GOOGLE_CLIENT_ID ||= "teste.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET ||= "segredo-teste";
    db = postgres(url!, { max: 1, onnotice: () => {} });
    ({ auth } = await import("@/lib/auth"));
    await db`delete from "user" where email in (${EMAIL}, ${FORA})`;
  });
  afterAll(async () => {
    await db`delete from tenants where id in (select tenant_id from memberships m join "user" u on u.id = m.user_id where u.email = ${EMAIL})`;
    await db`delete from "user" where email in (${EMAIL}, ${FORA})`;
    await db.end();
  });

  const signUp = (email: string) =>
    auth.api.signUpEmail({ body: { name: "Ana", email, password: PASS }, asResponse: true });

  it("e-mail fora da lista do piloto é barrado na hora", async () => {
    // Pela rede vira 403 { code: "NOT_ALLOWED" }; chamado direto, o hook lança
    await expect(signUp(FORA)).rejects.toMatchObject({ body: { code: "NOT_ALLOWED" } });
    expect((await db`select 1 from "user" where email = ${FORA}`).length).toBe(0);
  });

  it("cria a conta sem confirmar e sem sessão", async () => {
    const res = await signUp(EMAIL);
    expect(res.ok).toBe(true);
    expect(res.headers.getSetCookie().some((c) => c.includes("session_token=") && !c.includes("session_token=;"))).toBe(
      false,
    );
    const [u] = await db`select "emailVerified" from "user" where email = ${EMAIL}`;
    expect(u.emailVerified).toBe(false);
  });

  it("e-mail repetido responde igual (não denuncia quem tem conta)", async () => {
    const res = await signUp(EMAIL);
    expect(res.ok).toBe(true);
    expect((await db`select 1 from "user" where email = ${EMAIL}`).length).toBe(1);
  });

  it("sem confirmar, a senha certa não entra", async () => {
    const res = await auth.api.signInEmail({ body: { email: EMAIL, password: PASS }, asResponse: true });
    expect(res.status).toBe(403);
    expect(await res.text()).toContain("EMAIL_NOT_VERIFIED");
  });

  it("dona do e-mail entra pelo Google: a senha de quem não confirmou é apagada", async () => {
    const [{ id }] = await db`select id from "user" where email = ${EMAIL}`;
    const hook = auth.options.databaseHooks?.account?.create?.before;
    expect(hook).toBeTypeOf("function");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- o hook só lê providerId e userId
    await hook!({ providerId: "google", userId: id, accountId: "g-1" } as any);
    expect((await db`select 1 from account where "userId" = ${id} and "providerId" = 'credential'`).length).toBe(0);
  });

  it("o link do e-mail confirma, já entra e volta para o login (que leva ao Painel)", async () => {
    await db`delete from "user" where email = ${EMAIL}`;
    await signUp(EMAIL);
    const [{ id }] = await db`select id from "user" where email = ${EMAIL}`;
    const { createEmailVerificationToken } = await import("better-auth/api");
    const token = await createEmailVerificationToken(process.env.BETTER_AUTH_SECRET!, EMAIL, undefined, 3600, {
      userId: id,
    });
    const res = await auth.api.verifyEmail({ query: { token, callbackURL: "/login?confirmado=1" }, asResponse: true });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/login?confirmado=1");
    expect(res.headers.getSetCookie().some((c) => /session_token=[^;]+/.test(c))).toBe(true);
    const [u] = await db`select "emailVerified" from "user" where id = ${id}`;
    expect(u.emailVerified).toBe(true);
    // estúdio criado no cadastro, com ela como dona
    expect((await db`select 1 from memberships where user_id = ${id}`).length).toBe(1);
  });

  it("conta confirmada entra com a senha", async () => {
    const res = await auth.api.signInEmail({ body: { email: EMAIL, password: PASS }, asResponse: true });
    expect(res.ok).toBe(true);
    // e o hook do Google não mexe em conta confirmada
    const [{ id }] = await db`select id from "user" where email = ${EMAIL}`;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await auth.options.databaseHooks!.account!.create!.before!({ providerId: "google", userId: id } as any);
    expect((await db`select 1 from account where "userId" = ${id} and "providerId" = 'credential'`).length).toBe(1);
  });

  it("o servidor recusa senha sem maiúscula, número ou símbolo", async () => {
    for (const weak of ["senha-forte-123", "SenhaForte123", "Senha-forte-x"]) {
      await expect(
        auth.api.signUpEmail({ body: { name: "Ana", email: EMAIL, password: weak }, asResponse: true }),
      ).rejects.toThrow("WEAK_PASSWORD");
    }
  });
});
