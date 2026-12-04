import { describe, expect, it } from "vitest";
import { maskMoney, parseMoney } from "@/lib/money";
import { serviceInput } from "@/features/services/schema";

describe("maskMoney", () => {
  it("enche da direita: os dois últimos dígitos são centavos", () => {
    expect(maskMoney("1")).toBe("0,01");
    expect(maskMoney("15")).toBe("0,15");
    expect(maskMoney("150")).toBe("1,50");
    expect(maskMoney("15000")).toBe("150,00");
  });
  it("separa milhar com ponto", () => expect(maskMoney("123456")).toBe("1.234,56"));
  it("ignora zeros à esquerda e letras", () => expect(maskMoney("R$ 0012,5x0")).toBe("12,50"));
  it("vazio continua vazio para o placeholder aparecer", () => expect(maskMoney("")).toBe(""));
  it("corta acima do limite do serviço", () => expect(maskMoney("12345678901")).toBe("99.999,99"));
  it("o valor mascarado passa no schema em centavos", () => {
    const r = serviceInput.parse({
      name: "Corte",
      durationMin: "60",
      price: maskMoney("123456"),
      bufferMin: "0",
      color: "lav",
    });
    expect(r.price).toBe(123456);
  });
});

describe("maskMoney: campo do sinal", () => {
  it("apagar até só zeros esvazia o campo (não trava em 0,00)", () => {
    expect(maskMoney("0,0")).toBe("");
    expect(maskMoney("0,00")).toBe("");
  });
  it("digita 3000 e vira 30,00", () => expect(maskMoney("3000")).toBe("30,00"));
});

describe("parseMoney", () => {
  it("converte texto em reais para centavos", () => {
    expect(parseMoney("45,00")).toBe(4500);
    expect(parseMoney("1.234,56")).toBe(123456);
    expect(parseMoney("150")).toBe(15000);
    expect(parseMoney("0")).toBe(0);
  });
  it("devolve null para texto que não é valor", () => {
    expect(parseMoney("abc")).toBeNull();
    expect(parseMoney("")).toBeNull();
    expect(parseMoney("-5")).toBeNull();
    expect(parseMoney("100.000,00")).toBeNull();
  });
  it("aceita o que a máscara produz", () => expect(parseMoney(maskMoney("3200"))).toBe(3200));
});
