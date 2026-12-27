// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// Sem esta ação a conta do dono nunca tem o autenticador, e a conta que recebe não pode ser conectada.
const requireAdmin = vi.fn(async () => ({ userId: "admin" }));
vi.mock("@/features/admin/guard", () => ({ requireAdmin }));
const requireSession = vi.fn(async () => ({ user: { id: "admin", twoFactorEnabled: false } }));
vi.mock("@/lib/session", () => ({ requireSession }));
const enableTwoFactor = vi.fn();
vi.mock("@/lib/auth", () => ({ auth: { api: { enableTwoFactor } } }));
const confirmAdminCode = vi.fn();
vi.mock("@/features/admin/confirm-code", () => ({ confirmAdminCode }));
const logAdminAccess = vi.fn(async () => {});
vi.mock("@/features/admin/audit", () => ({ logAdminAccess }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const { startTwoFactorSetup, confirmTwoFactorSetup } = await import("@/features/admin/two-factor-actions");

beforeEach(() => {
  vi.clearAllMocks();
  requireSession.mockResolvedValue({ user: { id: "admin", twoFactorEnabled: false } });
});

describe("ativar o autenticador", () => {
  it("devolve o QR, a chave e os códigos de recuperação", async () => {
    enableTwoFactor.mockResolvedValue({ totpURI: "otpauth://totp/x?secret=ABC234", backupCodes: ["a-b"] });
    const r = await startTwoFactorSetup({ password: "" });
    expect(r).toMatchObject({ ok: true, data: { secret: "ABC234", backupCodes: ["a-b"] } });
    expect(r.ok && r.data.qr.startsWith("data:image/png")).toBe(true);
  });

  it("conta com senha: pede a senha", async () => {
    enableTwoFactor.mockRejectedValue({ body: { code: "INVALID_PASSWORD" } });
    expect(await startTwoFactorSetup({})).toMatchObject({ ok: false, code: "ADMIN_PASSWORD_REQUIRED" });
  });

  it("com o autenticador já ligado, não gera outro segredo", async () => {
    requireSession.mockResolvedValue({ user: { id: "admin", twoFactorEnabled: true } });
    expect(await startTwoFactorSetup({})).toMatchObject({ ok: false });
    expect(enableTwoFactor).not.toHaveBeenCalled();
  });

  it("primeiro código certo registra a ativação", async () => {
    confirmAdminCode.mockResolvedValue({ ok: true });
    expect(await confirmTwoFactorSetup({ code: "123456" })).toMatchObject({ ok: true });
    expect(confirmAdminCode).toHaveBeenCalledWith("admin", "123456");
    expect(logAdminAccess).toHaveBeenCalledWith({ userId: "admin", action: "2fa_enabled" });
  });

  it("código errado não registra", async () => {
    confirmAdminCode.mockResolvedValue({ ok: false, code: "ADMIN_CODE_INVALID" });
    expect(await confirmTwoFactorSetup({ code: "000000" })).toMatchObject({ ok: false });
    expect(logAdminAccess).not.toHaveBeenCalled();
  });
});
