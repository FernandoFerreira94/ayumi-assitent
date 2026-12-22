// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { codeLockedUntil, parseTotp } from "@/features/admin/confirm-code-rules";
import { readAdminState, readState, signAdminState, signState } from "@/features/payments/oauth-state";

describe("parseTotp", () => {
  it("aceita 6 dígitos, com ou sem espaço", () => {
    expect(parseTotp("123456")).toBe("123456");
    expect(parseTotp(" 123 456 ")).toBe("123456");
  });
  it("recusa o resto", () => {
    expect(parseTotp("12345")).toBeNull();
    expect(parseTotp("abcdef")).toBeNull();
    expect(parseTotp(123456)).toBeNull();
  });
});

describe("codeLockedUntil", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  const ago = (min: number) => new Date(now.getTime() - min * 60_000);
  it("4 erros em 15 min não travam; 5 travam até 15 min depois do último", () => {
    expect(codeLockedUntil([1, 2, 3, 4].map(ago), now)).toBeNull();
    expect(codeLockedUntil([1, 2, 3, 4, 5].map(ago), now)?.toISOString()).toBe("2026-12-17T12:14:00.000Z");
  });
  it("erros antigos não contam", () => {
    expect(codeLockedUntil([20, 21, 22, 23, 24].map(ago), now)).toBeNull();
  });
});

describe("state do OAuth do painel", () => {
  beforeEach(() => {
    process.env.BETTER_AUTH_SECRET = "segredo-de-teste-state";
  });
  it("ida e volta devolve o admin", () => {
    expect(readAdminState(signAdminState("user-123"))).toEqual({ userId: "user-123" });
  });
  it("vencido ou adulterado não vale", () => {
    const old = signAdminState("user-123", new Date(Date.now() - 20 * 60_000));
    expect(readAdminState(old)).toBeNull();
    expect(readAdminState(`${signAdminState("user-123")}x`)).toBeNull();
    expect(readAdminState(null)).toBeNull();
  });
  it("state de estabelecimento não vale no painel e o do painel não vale no salão", () => {
    const tenant = "123e4567-e89b-42d3-a456-426614174000";
    expect(readAdminState(signState(tenant))).toBeNull();
    expect(readState(signAdminState(tenant))).toBeNull();
  });
});
