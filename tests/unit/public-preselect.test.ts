import { describe, expect, it } from "vitest";
import { parsePreselect } from "@/app/s/[slug]/preselect";

const ID = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";

describe("parsePreselect (convite do WhatsApp)", () => {
  it("aceita serviço, dia e hora no formato certo", () => {
    expect(parsePreselect({ servico: ID, dia: "2030-05-14", hora: "09:30" })).toEqual({ serviceId: ID, date: "2030-05-14", time: "09:30" });
  });
  it("uuid inválido → null", () => {
    expect(parsePreselect({ servico: "abc", dia: "2030-05-14", hora: "09:30" })).toBeNull();
  });
  it("dia inválido → null", () => {
    expect(parsePreselect({ servico: ID, dia: "14/05/2030", hora: "09:30" })).toBeNull();
  });
  it("hora inválida → null", () => {
    expect(parsePreselect({ servico: ID, dia: "2030-05-14", hora: "9h" })).toBeNull();
  });
  it("parâmetro repetido (array) → null", () => {
    expect(parsePreselect({ servico: [ID, ID], dia: "2030-05-14", hora: "09:30" })).toBeNull();
  });
  it("faltando algum → null", () => {
    expect(parsePreselect({ servico: ID, dia: "2030-05-14" })).toBeNull();
  });
});
