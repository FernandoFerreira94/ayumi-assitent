import { describe, expect, it } from "vitest";
import { clientInput, normalizeInstagram } from "@/features/clients/schema";

describe("validação de cliente", () => {
  it("normaliza telefone para E.164", () => {
    const r = clientInput.parse({ name: " Maria ", phone: "(11) 98765-4321" });
    expect(r).toEqual({ name: "Maria", phone: "+5511987654321", notes: undefined });
  });
  it("recusa nome curto e telefone incompleto", () => {
    expect(clientInput.safeParse({ name: "A", phone: "(11) 98765-4321" }).success).toBe(false);
    expect(clientInput.safeParse({ name: "Maria", phone: "(11) 9876" }).success).toBe(false);
  });
});

describe("cliente sem telefone e Instagram", () => {
  it("telefone vazio ou ausente vira sem telefone; preenchido continua validado", () => {
    expect(clientInput.parse({ name: "Bia", phone: "" }).phone).toBeUndefined();
    expect(clientInput.parse({ name: "Bia" }).phone).toBeUndefined();
    expect(clientInput.parse({ name: "Bia", phone: "( ) -" }).phone).toBeUndefined();
    expect(clientInput.safeParse({ name: "Bia", phone: "(11) 9876" }).success).toBe(false);
  });
  it("normaliza o @ (arroba, maiúsculas, link do perfil) e recusa formato inválido", () => {
    expect(normalizeInstagram("")).toBeUndefined();
    expect(normalizeInstagram("  @Maria.Souza ")).toBe("maria.souza");
    expect(normalizeInstagram("https://www.instagram.com/bia_nails/?hl=pt")).toBe("bia_nails");
    expect(normalizeInstagram("bia nails")).toBeNull();
    expect(normalizeInstagram("a".repeat(31))).toBeNull();
    expect(clientInput.parse({ name: "Bia", instagram: "@bia" }).instagram).toBe("bia");
    const bad = clientInput.safeParse({ name: "Bia", instagram: "bia!" });
    expect(bad.success ? null : bad.error.issues[0]?.path[0]).toBe("instagram");
  });
});
