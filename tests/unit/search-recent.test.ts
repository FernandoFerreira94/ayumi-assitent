import { beforeEach, describe, expect, it } from "vitest";
import { pushRecent, readRecent } from "@/features/search/recent";

const KEY = "bubbly:busca:recentes";

describe("recentes da busca", () => {
  beforeEach(() => localStorage.clear());

  it("guarda só os 2 últimos, o mais novo primeiro", () => {
    pushRecent("a");
    pushRecent("b");
    pushRecent("c");
    expect(readRecent()).toEqual(["c", "b"]);
  });

  it("repetir um id não duplica, só sobe", () => {
    pushRecent("a");
    pushRecent("b");
    pushRecent("a");
    expect(readRecent()).toEqual(["a", "b"]);
  });

  it("JSON inválido ou formato errado vira lista vazia", () => {
    localStorage.setItem(KEY, "{nao e json");
    expect(readRecent()).toEqual([]);
    localStorage.setItem(KEY, JSON.stringify({ a: 1 }));
    expect(readRecent()).toEqual([]);
    localStorage.setItem(KEY, JSON.stringify([1, "ok", null]));
    expect(readRecent()).toEqual(["ok"]);
  });

  it("localStorage indisponível não quebra", () => {
    const original = Object.getOwnPropertyDescriptor(window, "localStorage")!;
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("negado");
      },
    });
    try {
      expect(readRecent()).toEqual([]);
      expect(() => pushRecent("a")).not.toThrow();
    } finally {
      Object.defineProperty(window, "localStorage", original);
    }
  });
});
