// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Cadastro repetido de conta não confirmada: o novo link leva o plano escolhido, mesmo aberto em outro navegador. */

const send = vi.hoisted(() =>
  vi.fn<(input: { body: { email: string; callbackURL: string } }) => Promise<void>>(async () => undefined),
);
let cookie: string | undefined;
vi.mock("better-auth", async (original) => ({
  ...(await original<typeof import("better-auth")>()),
  betterAuth: (options: unknown) => ({ options, api: { sendVerificationEmail: send } }),
}));
vi.mock("pg", () => ({ Pool: class {} }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "bubbly_plano" && cookie ? { value: cookie } : undefined),
  }),
}));

import { auth } from "@/lib/auth";

async function signUpAgain() {
  const { onExistingUserSignUp } = auth.options.emailAndPassword!;
  await onExistingUserSignUp!({ user: { email: "bia@x.com", emailVerified: false } } as never);
  await vi.waitFor(() => expect(send).toHaveBeenCalled());
  return send.mock.calls[0]![0].body.callbackURL;
}

beforeEach(() => {
  send.mockClear();
  cookie = undefined;
});

describe("reenvio no cadastro repetido", () => {
  it("leva o plano do cookie", async () => {
    cookie = "individual.a.0";
    expect(await signUpAgain()).toBe("/login?confirmado=1&plano=individual&ia=0&periodo=a");
  });

  it("sem cookie, fica como antes", async () => {
    expect(await signUpAgain()).toBe("/login?confirmado=1");
  });

  it("cookie adulterado não entra no endereço", async () => {
    cookie = "x&next=https://mal.example.a.1";
    expect(await signUpAgain()).toBe("/login?confirmado=1");
  });
});
