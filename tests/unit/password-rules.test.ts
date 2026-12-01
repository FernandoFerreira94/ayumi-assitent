import { describe, expect, it } from "vitest";
import { generatePassword, isStrongPassword, missingPasswordRules } from "@/lib/password";

describe("regras da senha do cadastro", () => {
  it("lista o que falta", () => {
    expect(missingPasswordRules("abc").map((r) => r.key)).toEqual(["length", "upper", "digit", "special"]);
    expect(missingPasswordRules("Senha123")).toHaveLength(1);
    expect(missingPasswordRules("Senha123!")).toEqual([]);
  });
  it("aceita acentos como letras e recusa espaço como especial", () => {
    expect(isStrongPassword("Ávila2024#")).toBe(true);
    expect(isStrongPassword("Avila 2024")).toBe(false);
  });
  it("recusa senha longa demais", () => {
    expect(isStrongPassword(`Aa1!${"x".repeat(200)}`)).toBe(false);
  });
});

describe("sugerir senha", () => {
  it("gera senhas fortes, diferentes e do tamanho pedido", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const pw = generatePassword();
      expect(pw).toHaveLength(16);
      expect(isStrongPassword(pw)).toBe(true);
      expect(pw).not.toMatch(/[IlO01]/);
      seen.add(pw);
    }
    expect(seen.size).toBe(200);
  });
});
