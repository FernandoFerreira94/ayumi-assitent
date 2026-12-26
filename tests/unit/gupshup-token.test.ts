// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { appToken, partnerTokenExpiry } from "@/features/messaging/gupshup-token";

vi.mock("@/db/client", () => ({
  getDb: () => ({}),
  withTenant: async () => {
    throw Object.assign(new Error("params: +5511999990001"), { code: "08006" });
  },
}));

const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
const jwt = (payload: unknown) => `${part({ alg: "HS256" })}.${part(payload)}.assinatura`;

describe("vencimento do token geral da Gupshup", () => {
  it("lê o `exp` do JWT", () => {
    expect(partnerTokenExpiry({ GUPSHUP_PARTNER_TOKEN: jwt({ exp: 1_800_000_000 }) })).toEqual(new Date(1_800_000_000_000));
  });

  it("null quando não dá para ler", () => {
    for (const token of [undefined, "", "nao-e-jwt", "a.b.c", jwt({}), jwt({ exp: "amanhã" }), jwt(null)])
      expect(partnerTokenExpiry({ GUPSHUP_PARTNER_TOKEN: token })).toBeNull();
  });
});

describe("token do app sem banco", () => {
  it("vira falha temporária e registra só o código do erro", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await expect(appToken("t1", new Date(), { env: { GUPSHUP_PARTNER_TOKEN: "geral" } })).rejects.toMatchObject({
        message: "gupshup_token",
        notSent: true,
      });
      const line = String(log.mock.calls[0][0]);
      expect(JSON.parse(line)).toMatchObject({ level: "warn", msg: "gupshup_token_failed", code: "08006" });
      expect(line).not.toMatch(/999990001|geral/);
    } finally {
      log.mockRestore();
    }
  });
});
