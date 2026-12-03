// @vitest-environment node
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { pkcePair, readState, signState } from "@/features/payments/oauth-state";

const T = "11111111-2222-3333-4444-555555555555";
const now = new Date("2026-12-03T14:00:00Z");

describe("state e PKCE do OAuth do Mercado Pago", () => {
  beforeEach(() => {
    process.env.BETTER_AUTH_SECRET = "segredo-1";
  });

  it("lê o estabelecimento de um state válido", () => {
    expect(readState(signState(T, now), now)).toEqual({ tenantId: T });
  });

  it("recusa state vencido (10 min), alterado ou de outro segredo", () => {
    const s = signState(T, now);
    expect(readState(s, new Date(now.getTime() + 11 * 60_000))).toBeNull();
    expect(readState(s.replace(T, "99999999-2222-3333-4444-555555555555"), now)).toBeNull();
    process.env.BETTER_AUTH_SECRET = "outro";
    expect(readState(s, now)).toBeNull();
    expect(readState(null, now)).toBeNull();
  });

  it("desafio = SHA-256 do verificador em base64url", () => {
    const { verifier, challenge } = pkcePair();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(challenge).toBe(createHash("sha256").update(verifier).digest("base64url"));
  });
});
