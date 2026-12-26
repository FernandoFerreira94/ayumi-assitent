// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// O SQL da revogação é conferido em tests/db/change-password.test.ts; aqui, só os dois ganchos da senha.
const revoke = vi.hoisted(() => vi.fn());
vi.mock("@/features/atalhos/device-key", () => ({ revokeSiriKeysOfUser: revoke }));
vi.mock("pg", () => ({
  Pool: class {
    query = async () => ({ rows: [] });
    connect = async () => ({ query: this.query, release: () => {} });
  },
}));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn(async () => true) }));

import { auth } from "@/lib/auth";

const user = { id: "u1", name: "Ana", email: "ana@t.test" };
const reset = () => auth.options.emailAndPassword.onPasswordReset({ user } as never);
const change = (returned: unknown = {}) =>
  auth.options.hooks.after({
    path: "/change-password",
    headers: new Headers(),
    context: { returned, newSession: { user } },
  } as never);

beforeEach(() => {
  revoke.mockReset();
  revoke.mockResolvedValue(undefined);
  vi.restoreAllMocks();
});

describe("senha trocada desliga as chaves da Siri", () => {
  it.each([
    ["pelo link do e-mail", reset],
    ["logado", change],
  ])("%s", async (_, run) => {
    await run();
    expect(revoke).toHaveBeenCalledExactlyOnceWith("u1");
  });

  it.each([
    ["pelo link do e-mail", reset],
    ["logado", change],
  ])("falha ao desligar não derruba a troca %s, e o log não leva a pessoa", async (_, run) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    revoke.mockRejectedValue(new Error("banco fora"));
    await expect(run()).resolves.not.toThrow();
    expect(error).toHaveBeenCalledOnce();
    const line = String(error.mock.calls[0]![0]);
    expect(line).toContain("siri_revoke_failed");
    expect(line).not.toContain("u1");
  });
});
