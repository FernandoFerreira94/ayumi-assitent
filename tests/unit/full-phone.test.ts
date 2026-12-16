import { describe, expect, it } from "vitest";
import { fullPhoneOf } from "@/features/clients/core";

describe("fullPhoneOf (telefone completo na busca)", () => {
  it("DDD + número, com ou sem máscara", () => {
    expect(fullPhoneOf("(11) 98765-4321")).toBe("+5511987654321");
    expect(fullPhoneOf("1133334444")).toBe("+551133334444");
  });
  it("tira o 55 do país na frente", () => {
    expect(fullPhoneOf("+55 11 98765-4321")).toBe("+5511987654321");
    expect(fullPhoneOf("5511987654321")).toBe("+5511987654321");
    expect(fullPhoneOf("551133334444")).toBe("+551133334444");
  });
  it("55 como DDD (RS) com 10 ou 11 dígitos fica", () => {
    expect(fullPhoneOf("55 99999-8888")).toBe("+5555999998888");
  });
  it("parcial ou nome: null", () => {
    expect(fullPhoneOf("98765")).toBeNull();
    expect(fullPhoneOf("Maria")).toBeNull();
  });
});
