import { describe, expect, it } from "vitest";
import { identifySender, phoneKey, type SenderLookup } from "@/features/suporte-ia/identify";

const A = { id: "a", name: "Bella" };
const B = { id: "b", name: "Espaço Lu" };

function fake(owners: Record<string, { id: string; name: string }[]>, staff: Record<string, { id: string; name: string }[]>): SenderLookup {
  return {
    owners: async (p) => owners[phoneKey(p)] ?? [],
    staff: async (p) => staff[phoneKey(p)] ?? [],
  };
}

const P = "+5512992184940";
const K = phoneKey(P);

describe("identifySender", () => {
  it("dono de 1 estúdio", async () => {
    expect(await identifySender(P, fake({ [K]: [A] }, {}))).toEqual({ kind: "owner", tenants: [A] });
  });
  it("dono de 2 estúdios", async () => {
    expect(await identifySender(P, fake({ [K]: [A, B] }, {}))).toEqual({ kind: "owner", tenants: [A, B] });
  });
  it("só profissional", async () => {
    expect(await identifySender(P, fake({}, { [K]: [B] }))).toEqual({ kind: "staff", tenants: [B] });
  });
  it("dono de A e profissional de B: dono vence e B não entra", async () => {
    expect(await identifySender(P, fake({ [K]: [A] }, { [K]: [B] }))).toEqual({ kind: "owner", tenants: [A] });
  });
  it("ninguém", async () => {
    expect(await identifySender(P, fake({}, {}))).toEqual({ kind: "unknown", tenants: [] });
  });
});

describe("phoneKey", () => {
  it("formatos diferentes dão a mesma chave", () => {
    expect(phoneKey("+55 (12) 99218-4940")).toBe(K);
    expect(phoneKey("5512992184940")).toBe(K);
    expect(phoneKey("+5512992184940")).toBe(K);
  });
  it("celular sem o 9 casa com o com 9", () => {
    expect(phoneKey("+551292184940")).toBe(K);
    expect(phoneKey("12 9218-4940")).toBe(K);
  });
  it("vazio vira chave vazia", () => {
    expect(phoneKey("")).toBe("");
  });
});
