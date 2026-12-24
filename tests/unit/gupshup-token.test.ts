// @vitest-environment node
import { describe, expect, it } from "vitest";
import { partnerTokenExpiry } from "@/features/messaging/gupshup-token";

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
