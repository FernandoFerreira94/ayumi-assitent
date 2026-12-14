import { describe, expect, it } from "vitest";
import { maskPixKey, payoutLabel, payoutNeedsSetup, payoutOf } from "@/features/payments/payout";

const base = { mode: "pix_key" as const, mpOn: true, accountActive: true, pixKey: null };

describe("payoutOf", () => {
  it("Mercado Pago escolhido, ligado e com conta ativa", () => {
    expect(payoutOf({ ...base, mode: "mercadopago", pixKey: "a@b.com" })).toEqual({ kind: "mercadopago" });
  });
  it("Mercado Pago escolhido com a conta caída avisa", () => {
    expect(payoutOf({ ...base, mode: "mercadopago", accountActive: false })).toEqual({ kind: "mercadopago_off" });
  });
  it("Mercado Pago desligado no servidor cai na chave Pix (igual ao envio)", () => {
    expect(payoutOf({ ...base, mode: "mercadopago", mpOn: false, pixKey: "ana@gmail.com" })).toEqual({
      kind: "pix",
      key: "a•••@gmail.com",
    });
  });
  it("Pix próprio sem chave = nada configurado", () => {
    expect(payoutOf(base)).toEqual({ kind: "none" });
    expect(payoutOf({ ...base, pixKey: "   " })).toEqual({ kind: "none" });
  });
});

describe("maskPixKey", () => {
  it("nunca mostra a chave inteira", () => {
    expect(maskPixKey("ana.silva@gmail.com")).toBe("a•••@gmail.com");
    expect(maskPixKey("(12) 98123-4567")).toBe("celular final 4567");
    expect(maskPixKey("529.982.247-25")).toBe("CPF final 4725");
    expect(maskPixKey("11.222.333/0001-81")).toBe("CNPJ final 0181");
    expect(maskPixKey("123e4567-e89b-12d3-a456-426614174000")).toBe("aleatória final 4000");
  });
});

describe("payoutLabel", () => {
  it("diz por onde entra o dinheiro", () => {
    expect(payoutLabel({ kind: "mercadopago" })).toBe("Recebe pelo Mercado Pago");
    expect(payoutLabel({ kind: "pix", key: "CPF final 4725" })).toBe("Recebe na sua chave Pix · CPF final 4725");
    expect(payoutNeedsSetup({ kind: "none" })).toBe(true);
    expect(payoutNeedsSetup({ kind: "mercadopago" })).toBe(false);
  });
});
