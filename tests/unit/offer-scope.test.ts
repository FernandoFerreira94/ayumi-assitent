import { describe, expect, it } from "vitest";
import { canOwnOffers, inScope, normalizeScope, scopeLabel } from "@/features/wallet/offer-scope";

const NAMES = { a: "Bia", b: "Ana", c: "Carla" };

describe("escopo por profissional", () => {
  it("sem escopo (null) vale com qualquer profissional; com escopo, só com quem está nele", () => {
    expect(inScope(null, "a")).toBe(true);
    expect(inScope(["b"], "a")).toBe(false);
    expect(inScope(["b"], "b")).toBe(true);
  });

  it("chave nunca mexida segue o vínculo; mexida, manda ela", () => {
    expect(canOwnOffers("employee", null)).toBe(false);
    expect(canOwnOffers("rent", null)).toBe(true);
    expect(canOwnOffers("partner", null)).toBe(true);
    expect(canOwnOffers("partner", false)).toBe(false);
    expect(canOwnOffers("employee", true)).toBe(true);
  });

  it("selo do cartão", () => {
    expect(scopeLabel(null, NAMES)).toBe("Salão todo");
    expect(scopeLabel(["a"], NAMES)).toBe("Só com Bia");
    expect(scopeLabel(["a", "b"], NAMES)).toBe("Bia e Ana");
    expect(scopeLabel(["a", "b", "c"], NAMES)).toBe("Bia e mais 2");
  });

  it("escopo recebido da tela: vazio é o salão todo, desconhecida é recusada, repetida some", () => {
    expect(normalizeScope([], ["a"])).toEqual({ ok: true, data: null });
    expect(normalizeScope(null, ["a"])).toEqual({ ok: true, data: null });
    expect(normalizeScope(["x"], ["a"])).toEqual({ ok: false, code: "VALIDATION", field: "professionalIds" });
    expect(normalizeScope(["b", "a", "b"], ["a", "b"])).toEqual({ ok: true, data: ["a", "b"] });
  });
});
