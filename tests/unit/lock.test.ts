import { render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signOutAndReload } from "@/components/nav/SignOutButton";
import { confirmIdentity, lockPlugin, resetLock } from "@/features/native/lock";
import { DeleteAccountSheet } from "@/features/salon/DeleteAccountSheet";

const m = vi.hoisted(() => ({
  native: true,
  installed: true,
  bridge: { status: vi.fn(), setOptions: vi.fn(), confirm: vi.fn(), reset: vi.fn() },
  problem: vi.fn(),
  signOut: vi.fn(),
  deleteAccount: vi.fn(),
  typedConfirm: null as null | ((text: string) => Promise<boolean>),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: () => m.native,
    isPluginAvailable: (name: string) => m.installed && name === "BubblyLock",
  },
  registerPlugin: () => m.bridge,
}));
vi.mock("@/components/feedback/toast", () => ({ notify: { problem: m.problem, error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: m.signOut } }));
vi.mock("@/features/push/enable", () => ({ disablePushOnSignOut: vi.fn() }));
vi.mock("@/features/native/device-link", () => ({ unlinkDeviceOnSignOut: vi.fn() }));
vi.mock("@/features/salon/actions", () => ({ deleteAccount: m.deleteAccount }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/components/ui/TypeToConfirmSheet", () => ({
  TypeToConfirmSheet: (p: { onConfirm: (text: string) => Promise<boolean> }) => {
    m.typedConfirm = p.onConfirm;
    return null;
  },
}));

const replace = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  m.native = true;
  m.installed = true;
  m.bridge.confirm.mockResolvedValue({ ok: true });
  m.bridge.reset.mockResolvedValue(undefined);
  m.signOut.mockResolvedValue({ error: null });
  vi.stubGlobal("location", { replace });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("confirmIdentity", () => {
  it.each([
    ["sem app nativo", { native: false }],
    ["app sem o plugin", { installed: false }],
  ])("%s: libera sem chamar o nativo", async (_, env) => {
    Object.assign(m, env);
    expect(lockPlugin()).toBeNull();
    await expect(confirmIdentity("x")).resolves.toBe(true);
    expect(m.bridge.confirm).not.toHaveBeenCalled();
  });

  it("confirmou: true, com o motivo repassado", async () => {
    await expect(confirmIdentity("Cancelar")).resolves.toBe(true);
    expect(m.bridge.confirm).toHaveBeenCalledWith({ reason: "Cancelar" });
  });

  it("não confirmou: false, sem toast", async () => {
    m.bridge.confirm.mockResolvedValue({ ok: false });
    await expect(confirmIdentity("x")).resolves.toBe(false);
    expect(m.problem).not.toHaveBeenCalled();
  });

  it("nativo lança: false, avisa e libera o próximo pedido", async () => {
    m.bridge.confirm.mockRejectedValueOnce(new Error("nativo"));
    await expect(confirmIdentity("x")).resolves.toBe(false);
    expect(m.problem).toHaveBeenCalledWith("Não deu para confirmar", "Tente de novo.");
    await expect(confirmIdentity("x")).resolves.toBe(true);
  });

  it("toque duplo: um pedido só, o segundo recebe false sem toast", async () => {
    const both = Promise.all([confirmIdentity("x"), confirmIdentity("x")]);
    await expect(both).resolves.toEqual([true, false]);
    expect(m.bridge.confirm).toHaveBeenCalledTimes(1);
    expect(m.problem).not.toHaveBeenCalled();
  });
});

describe("resetLock", () => {
  it.each([
    ["sem app nativo", { native: false }],
    ["app sem o plugin", { installed: false }],
  ])("%s: não chama o nativo", async (_, env) => {
    Object.assign(m, env);
    await resetLock();
    expect(m.bridge.reset).not.toHaveBeenCalled();
  });

  it("nativo lança: não propaga", async () => {
    m.bridge.reset.mockRejectedValue(new Error("nativo"));
    await expect(resetLock()).resolves.toBeUndefined();
  });

  it("nativo não responde: desiste em 2 s", async () => {
    vi.useFakeTimers();
    m.bridge.reset.mockReturnValue(new Promise(() => {}));
    const done = vi.fn();
    void resetLock().then(done);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(done).toHaveBeenCalled();
  });
});

describe("saída da conta", () => {
  it.each([
    ["sem rede", () => m.signOut.mockRejectedValue(new Error("rede"))],
    ["servidor recusa", () => m.signOut.mockResolvedValue({ error: {} })],
  ])("%s: o bloqueio continua ligado", async (_, fail) => {
    fail();
    await expect(signOutAndReload()).resolves.toBe(false);
    expect(m.bridge.reset).not.toHaveBeenCalled();
  });

  it("deu certo: desliga o bloqueio uma vez, antes de recarregar", async () => {
    await expect(signOutAndReload()).resolves.toBe(true);
    expect(m.bridge.reset).toHaveBeenCalledTimes(1);
    expect(m.bridge.reset.mock.invocationCallOrder[0]).toBeLessThan(replace.mock.invocationCallOrder[0]);
  });
});

describe("excluir conta", () => {
  async function exclude(res: unknown) {
    m.deleteAccount.mockResolvedValue(res);
    render(createElement(DeleteAccountSheet));
    await m.typedConfirm!("EXCLUIR");
  }

  it("apagou: desliga o bloqueio", async () => {
    await exclude({ ok: true });
    expect(m.bridge.reset).toHaveBeenCalledTimes(1);
  });

  it("não apagou: o bloqueio continua ligado", async () => {
    await exclude({ ok: false, code: "UNKNOWN" });
    expect(m.bridge.reset).not.toHaveBeenCalled();
  });
});
