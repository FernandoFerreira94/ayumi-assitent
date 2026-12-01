import { beforeEach, describe, expect, it, vi } from "vitest";
import { readRememberedEmail, saveRememberedEmail } from "@/features/auth/remember-email";

describe("lembrar meu e-mail", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });

  it("guarda quando marcado e esquece quando desmarcado", () => {
    expect(readRememberedEmail()).toBe("");
    saveRememberedEmail("ana@salao.com.br", true);
    expect(readRememberedEmail()).toBe("ana@salao.com.br");
    saveRememberedEmail("ana@salao.com.br", false);
    expect(readRememberedEmail()).toBe("");
  });

  it("sem armazenamento (aba privada) não quebra", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    });
    expect(readRememberedEmail()).toBe("");
    expect(() => saveRememberedEmail("a@b.co", true)).not.toThrow();
  });
});
