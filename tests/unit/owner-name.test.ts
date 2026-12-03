import { describe, expect, it } from "vitest";
import { firstName, hasOwnerName, joinOwnerName, splitOwnerName } from "@/features/salon/owner-name";

describe("splitOwnerName e joinOwnerName", () => {
  it("parte o nome completo: primeiro token é o nome, o resto é o sobrenome", () => {
    expect(splitOwnerName("Carla Mendes")).toEqual({ first: "Carla", last: "Mendes" });
    expect(splitOwnerName("Ana Maria da Silva")).toEqual({ first: "Ana", last: "Maria da Silva" });
    expect(splitOwnerName("  Carla   Mendes  ")).toEqual({ first: "Carla", last: "Mendes" });
  });

  it("nome só, vazio ou nulo não inventa sobrenome", () => {
    expect(splitOwnerName("Carla")).toEqual({ first: "Carla", last: "" });
    expect(splitOwnerName("")).toEqual({ first: "", last: "" });
    expect(splitOwnerName(null)).toEqual({ first: "", last: "" });
  });

  it("junta os dois campos em um só, com um espaço", () => {
    expect(joinOwnerName("Carla", "Mendes")).toBe("Carla Mendes");
    expect(joinOwnerName("  Ana  ", "  Maria da Silva ")).toBe("Ana Maria da Silva");
    expect(joinOwnerName("Carla", "")).toBe("Carla");
  });

  it("ida e volta conserva o nome completo típico", () => {
    const full = "Carla Mendes";
    const { first, last } = splitOwnerName(full);
    expect(joinOwnerName(first, last)).toBe(full);
  });
});

describe("firstName", () => {
  it("usa só o primeiro nome quando o app se dirige à pessoa", () => {
    expect(firstName("Carla Mendes")).toBe("Carla");
    expect(firstName("Ana Maria da Silva")).toBe("Ana");
    expect(firstName("  Carla  ")).toBe("Carla");
  });

  it("devolve vazio quando não há nome", () => {
    expect(firstName("")).toBe("");
    expect(firstName(null)).toBe("");
    expect(firstName(undefined)).toBe("");
  });
});

describe("hasOwnerName", () => {
  it("basta o primeiro nome; sobrenome não é obrigatório", () => {
    expect(hasOwnerName("Carla Mendes")).toBe(true);
    expect(hasOwnerName("Carla")).toBe(true);
    expect(hasOwnerName("   ")).toBe(false);
    expect(hasOwnerName("")).toBe(false);
    expect(hasOwnerName(null)).toBe(false);
  });

  it("nome só vira owner_name sem espaço sobrando", () => {
    expect(joinOwnerName("Carla", "")).toBe("Carla");
    expect(joinOwnerName(" Carla ", "  ")).toBe("Carla");
  });
});
