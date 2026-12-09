import { describe, expect, it } from "vitest";
import { initialServiceIds } from "@/features/waitlist/rules";

const bookable = [
  { id: "s1", name: "Limpeza de pele" },
  { id: "s2", name: "Massagem" },
];

describe("lista de espera pela ficha: serviço já marcado", () => {
  it("marca o último serviço dela quando ele ainda está à venda", () => {
    expect(initialServiceIds("s2", bookable)).toEqual(["s2"]);
  });
  it("cliente nova (sem visita) começa sem serviço marcado", () => {
    expect(initialServiceIds(null, bookable)).toEqual([]);
  });
  it("serviço que saiu do catálogo não vem marcado", () => {
    expect(initialServiceIds("s9", bookable)).toEqual([]);
  });
});
