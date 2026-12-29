import { describe, expect, it } from "vitest";
import { CLIENT_PHONE, maskClientPhone, maskPhone, phoneLabel as label, toClientE164, toE164 } from "@/lib/phone";
import { fullPhoneOf } from "@/features/clients/core";

describe("maskPhone", () => {
  it("formata celular de 11 dígitos", () => expect(maskPhone("11987650000")).toBe("(11) 98765-0000"));
  it("formata fixo de 10 dígitos", () => expect(maskPhone("1134567890")).toBe("(11) 3456-7890"));
  it("aceita digitação parcial", () => {
    expect(maskPhone("1")).toBe("(1");
    expect(maskPhone("119")).toBe("(11) 9");
    expect(maskPhone("")).toBe("");
  });
  it("ignora letras e corta o excesso", () => expect(maskPhone("(11) 98765-0000999")).toBe("(11) 98765-0000"));
});

describe("toE164", () => {
  it("converte para +55", () => expect(toE164("(11) 98765-0000")).toBe("+5511987650000"));
  it("não duplica o 55", () => expect(toE164("+55 11 98765-0000")).toBe("+5511987650000"));
  it("recusa número incompleto", () => expect(toE164("(11) 9876")).toBeNull());
});

describe("phoneLabel", () => {
  it("mostra o telefone guardado e vazio para quem não tem", async () => {
    const { phoneLabel } = await import("@/lib/phone");
    expect(phoneLabel("+5511987654321")).toBe("(11) 98765-4321");
    expect(phoneLabel(null)).toBe("");
    expect(phoneLabel("anon:123")).toBe("");
  });
});

describe("telefone de cliente de fora do Brasil", () => {
  it("com + e outro país, guarda como veio", () => {
    expect(toClientE164("+1 415 555 2671")).toBe("+14155552671");
    expect(toClientE164("+351 912 345 678")).toBe("+351912345678");
  });
  it("+55 e número sem + continuam brasileiros", () => {
    expect(toClientE164("+55 11 98765-0000")).toBe("+5511987650000");
    expect(toClientE164("(11) 98765-0000")).toBe("+5511987650000");
    expect(toClientE164("351912345678")).toBeNull();
  });
  it("recusa estrangeiro curto ou longo demais", () => {
    expect(toClientE164("+1234567")).toBeNull();
    expect(toClientE164("+1234567890123456")).toBeNull();
    expect(toClientE164("+55 11 9876")).toBeNull();
  });
  it("a máscara só muda quando começa com +", () => {
    expect(maskClientPhone("+351 912-345")).toBe("+351912345");
    expect(maskClientPhone("+")).toBe("+");
    expect(maskClientPhone("11987650000")).toBe("(11) 98765-0000");
  });
  it("mostra o estrangeiro inteiro e salva igual sem mexer", () => {
    expect(label("+351912345678")).toBe("+351912345678");
    expect(toClientE164(maskClientPhone(label("+351912345678")))).toBe("+351912345678");
  });
  it("padrão aceito na importação", () => {
    expect(CLIENT_PHONE.test("+351912345678")).toBe(true);
    expect(CLIENT_PHONE.test("+5511987650000")).toBe(true);
    expect(CLIENT_PHONE.test("+551198")).toBe(false);
  });
  it("busca pelo número completo de fora", () => {
    expect(fullPhoneOf("+351 912 345 678")).toBe("+351912345678");
    expect(fullPhoneOf("+55 11 98765-0000")).toBe("+5511987650000");
  });
});

describe("cadastro e importação com número de fora", () => {
  it("clientInput guarda o número de outro país", async () => {
    const { clientInput } = await import("@/features/clients/schema");
    expect(clientInput.parse({ name: "John", phone: "+1 415 555 2671" }).phone).toBe("+14155552671");
  });
  it("arquivo .csv importa o número de outro país", async () => {
    const { parseCsv } = await import("@/features/contacts/parse");
    expect(JSON.stringify(parseCsv("Nome,Telefone\nMaria,+351 912 345 678\n"))).toContain('"+351912345678"');
  });
});
