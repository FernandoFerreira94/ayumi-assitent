import { describe, expect, it } from "vitest";
import { addressColumns, EMPTY_ADDRESS, parseOptionalAddress } from "@/features/salon/address";

const full = {
  cep: "12245-000",
  street: "Rua das Flores",
  number: "430",
  complement: "",
  district: "Centro",
  city: "São José dos Campos",
  state: "SP",
};

describe("parseOptionalAddress", () => {
  it("tudo vazio ou só espaços: sem endereço, sem erro", () => {
    expect(parseOptionalAddress(EMPTY_ADDRESS)).toEqual({ ok: true, address: null });
    const spaces = Object.fromEntries(Object.keys(EMPTY_ADDRESS).map((k) => [k, "  "]));
    expect(parseOptionalAddress(spaces as typeof EMPTY_ADDRESS)).toEqual({ ok: true, address: null });
  });

  it("só o CEP: aponta a rua, o primeiro campo que falta", () => {
    expect(parseOptionalAddress({ ...EMPTY_ADDRESS, cep: "12245-000" })).toEqual({ ok: false, field: "street" });
  });

  it("sem número: aponta o número", () => {
    expect(parseOptionalAddress({ ...full, number: "" })).toEqual({ ok: false, field: "number" });
  });

  it("completo, sem complemento: passa", () => {
    const r = parseOptionalAddress(full);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.address).toMatchObject({ cep: "12245000", street: "Rua das Flores", state: "SP" });
  });
});

describe("addressColumns", () => {
  it("complemento vazio vira null e a linha pronta acompanha", () => {
    const r = parseOptionalAddress(full);
    if (!r.ok || !r.address) throw new Error("esperava endereço");
    const c = addressColumns(r.address);
    expect(c.addressComplement).toBeNull();
    expect(c.address).toBe("Rua das Flores, 430 - Centro, São José dos Campos - SP, 12245-000");
  });
});
