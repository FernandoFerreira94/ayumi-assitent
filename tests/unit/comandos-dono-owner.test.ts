import { describe, expect, it } from "vitest";
import { sameOwnerPhone } from "@/features/comandos-dono/owner-phone";

describe("número do dono", () => {
  const saved = "+5511988887777";
  it("casa o número exato e a versão sem o nono dígito que o WhatsApp entrega", () => {
    expect(sameOwnerPhone("5511988887777", saved)).toBe(true);
    expect(sameOwnerPhone("551188887777", saved)).toBe(true);
  });
  it("número sem 55 (outro país) ou diferente não é o dono", () => {
    expect(sameOwnerPhone("11988887777", saved)).toBe(false);
    expect(sameOwnerPhone("5511988887776", saved)).toBe(false);
    expect(sameOwnerPhone("5521988887777", saved)).toBe(false);
  });
});
