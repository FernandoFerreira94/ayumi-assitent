import { afterEach, describe, expect, it, vi } from "vitest";
import { offerToSavePassword } from "@/features/auth/save-password";

const w = window as unknown as { PasswordCredential?: unknown };

afterEach(() => {
  delete w.PasswordCredential;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function stubCredentials(store: (c: unknown) => Promise<unknown>) {
  vi.stubGlobal("navigator", { ...navigator, credentials: { store } });
}

describe("offerToSavePassword", () => {
  it("sem PasswordCredential (Safari, iPhone, Firefox) não faz nada", async () => {
    const store = vi.fn();
    stubCredentials(store);
    expect(await offerToSavePassword("a@b.com", "segredo123")).toBe(false);
    expect(store).not.toHaveBeenCalled();
  });

  it("Chrome/Android: pede para salvar e-mail e senha", async () => {
    w.PasswordCredential = class {
      constructor(public data: { id: string; password: string }) {}
    };
    const store = vi.fn().mockResolvedValue(undefined);
    stubCredentials(store);
    expect(await offerToSavePassword("a@b.com", "segredo123")).toBe(true);
    expect(store.mock.calls[0][0]).toMatchObject({ data: { id: "a@b.com", password: "segredo123" } });
  });

  it("erro ou demora não travam o login", async () => {
    w.PasswordCredential = class {};
    stubCredentials(() => Promise.reject(new Error("x")));
    expect(await offerToSavePassword("a@b.com", "segredo123")).toBe(false);

    vi.useFakeTimers();
    stubCredentials(() => new Promise(() => {}));
    const p = offerToSavePassword("a@b.com", "segredo123");
    await vi.advanceTimersByTimeAsync(1600);
    expect(await p).toBe(false);
  });

  it("sem e-mail ou senha não chama nada", async () => {
    expect(await offerToSavePassword("", "x")).toBe(false);
  });
});
