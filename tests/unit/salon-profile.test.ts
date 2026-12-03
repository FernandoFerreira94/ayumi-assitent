import { describe, expect, it } from "vitest";
import { onboardingSalonInput, personNameInput, phoneFromWhatsapp, salonInput } from "@/features/salon/schema";
import { joinOwnerName } from "@/features/salon/owner-name";

describe("phoneFromWhatsapp", () => {
  it("normaliza o número do WhatsApp e devolve o 9 do celular", () => {
    expect(phoneFromWhatsapp("+5511987654321")).toBe("+5511987654321");
    expect(phoneFromWhatsapp("+551187654321")).toBe("+5511987654321");
    expect(phoneFromWhatsapp("+551134567890")).toBe("+551134567890");
  });
  it("ignora vazio ou número de fora", () => {
    expect(phoneFromWhatsapp(null)).toBeNull();
    expect(phoneFromWhatsapp("+14155550100")).toBeNull();
  });
});

describe("salonInput", () => {
  const base = { name: "Studio", ownerName: "", businessPhone: "" };
  it("exige ao menos um segmento", () => {
    expect(salonInput.safeParse({ ...base, segments: [] }).success).toBe(false);
    expect(salonInput.safeParse({ ...base, segments: ["nail_designer", "lash_designer"] }).success).toBe(true);
  });
  it("telefone comercial é opcional e sai em E.164", () => {
    const seg = { segments: ["nail_designer"] };
    expect(salonInput.parse({ ...base, ...seg }).businessPhone).toBeNull();
    expect(salonInput.parse({ ...base, ...seg, businessPhone: "(11) 98765-4321" }).businessPhone).toBe("+5511987654321");
    expect(salonInput.safeParse({ ...base, ...seg, businessPhone: "9876" }).success).toBe(false);
  });
});

describe("personNameInput", () => {
  it("exige só o nome; sobrenome pode ficar vazio", () => {
    expect(personNameInput.safeParse({ firstName: "", lastName: "Mendes" }).success).toBe(false);
    expect(personNameInput.safeParse({ firstName: "Carla", lastName: "" }).success).toBe(true);
    expect(personNameInput.safeParse({ firstName: "Carla", lastName: "Mendes" }).success).toBe(true);
  });
});

describe("onboardingSalonInput", () => {
  const base = {
    name: "Studio Carla",
    ownerName: "Carla Mendes",
    businessPhone: "(12) 98765-4321",
    segments: ["nail_designer"],
  };
  it("exige nome completo e segmento; telefone é opcional", () => {
    expect(onboardingSalonInput.safeParse(base).success).toBe(true);
    expect(onboardingSalonInput.parse(base).businessPhone).toBe("+5512987654321");
    expect(onboardingSalonInput.parse(base).ownerName).toBe("Carla Mendes");
    // Telefone opcional na entrada: vazio vira null, inválido continua barrado
    expect(onboardingSalonInput.parse({ ...base, businessPhone: "" }).businessPhone).toBeNull();
    expect(onboardingSalonInput.safeParse({ ...base, businessPhone: "123" }).success).toBe(false);
    expect(onboardingSalonInput.safeParse({ ...base, ownerName: "Carla" }).success).toBe(true);
    expect(onboardingSalonInput.safeParse({ ...base, ownerName: "" }).success).toBe(false);
    expect(onboardingSalonInput.safeParse({ ...base, segments: [] }).success).toBe(false);
    expect(onboardingSalonInput.safeParse({ ...base, name: "" }).success).toBe(false);
  });

  it("o nome juntado dos dois campos passa na validação", () => {
    expect(onboardingSalonInput.safeParse({ ...base, ownerName: joinOwnerName("Carla", "Mendes") }).success).toBe(true);
  });
});
