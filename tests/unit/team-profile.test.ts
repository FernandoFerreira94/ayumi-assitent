import { describe, expect, it } from "vitest";
import {
  isoDate,
  normalizeInstagram,
  validateMyProfile,
  setupModeOf,
  validatePix,
  validateProfile,
  type ProfileInput,
} from "@/features/team/profile";

const TODAY = "2026-12-13";
const base: ProfileInput = {
  name: "Bia",
  fullName: "Beatriz dos Santos",
  birthDate: "1998-05-20",
  instagram: "@bia.santos",
  phone: "(12) 98123-4567",
  email: " Bia@Exemplo.COM ",
  profession: "Manicure",
  bond: "employee",
};
const failsOn = (field: keyof ProfileInput, value: string) =>
  expect(validateProfile({ ...base, [field]: value }, TODAY)).toEqual({ ok: false, code: "VALIDATION", field });

describe("validateProfile", () => {
  it("normaliza telefone, e-mail e Instagram", () => {
    expect(validateProfile(base, TODAY)).toEqual({
      ok: true,
      data: {
        name: "Bia",
        fullName: "Beatriz dos Santos",
        birthDate: "1998-05-20",
        instagram: "bia.santos",
        phoneE164: "+5512981234567",
        email: "bia@exemplo.com",
        profession: "Manicure",
        bond: "employee",
      },
    });
  });

  it("aponta o campo errado", () => {
    failsOn("name", "B");
    failsOn("fullName", "Ana");
    failsOn("fullName", "Beatriz");
    failsOn("birthDate", "1998-02-30");
    failsOn("birthDate", "2027-01-01");
    failsOn("birthDate", "2012-12-14"); // 13 anos
    failsOn("birthDate", "1925-12-13"); // 101 anos
    failsOn("phone", "(12) 3456-7890");
    failsOn("email", "bia.exemplo.com");
    failsOn("profession", "  ");
    failsOn("profession", "x".repeat(41));
  });

  it("aceita exatamente 14 anos", () => {
    expect(validateProfile({ ...base, birthDate: "2012-12-13" }, TODAY).ok).toBe(true);
  });
});

describe("nascimento opcional", () => {
  it("vazio passa e vira null, no cadastro e no primeiro acesso", () => {
    const full = validateProfile({ ...base, birthDate: "" }, TODAY);
    expect(full.ok && full.data.birthDate).toBeNull();
    const mine = validateMyProfile({ fullName: "Beatriz dos Santos", birthDate: "", instagram: null }, TODAY);
    expect(mine.ok && mine.data.birthDate).toBeNull();
  });

  it("data pela metade continua sendo erro, não vira vazio", () => {
    expect(isoDate("")).toBe("");
    expect(isoDate("12/04")).toBe("12/04");
    failsOn("birthDate", isoDate("12/04"));
  });
});

describe("setupModeOf", () => {
  it("CLT segue o salão; parceria e aluguel montam o próprio", () => {
    expect([setupModeOf("employee"), setupModeOf("partner"), setupModeOf("rent")]).toEqual(["salon", "own", "own"]);
  });
});

describe("normalizeInstagram", () => {
  it("aceita @, URL e espaços; vazio ou inválido vira null", () => {
    expect(normalizeInstagram(" https://www.instagram.com/Bia.Santos/?hl=pt ")).toBe("bia.santos");
    expect(normalizeInstagram("")).toBeNull();
    expect(normalizeInstagram("bia santos!")).toBeNull();
    expect(normalizeInstagram("a".repeat(31))).toBeNull();
  });
});

describe("validatePix", () => {
  const pix = (type: "phone" | "cpf" | "email" | "random", key: string, holder = "Beatriz Santos") =>
    validatePix({ type, key, holder });
  const bad = (field: string) => ({ ok: false, code: "VALIDATION", field });

  it("normaliza cada tipo de chave", () => {
    expect(pix("cpf", "529.982.247-25")).toMatchObject({ ok: true, data: { key: "52998224725" } });
    expect(pix("phone", "(12) 98123-4567")).toMatchObject({ ok: true, data: { key: "+5512981234567" } });
    expect(pix("email", " Bia@X.com ")).toMatchObject({ ok: true, data: { key: "bia@x.com" } });
    expect(pix("random", "123E4567-E89B-12D3-A456-426614174000")).toMatchObject({
      ok: true,
      data: { key: "123e4567-e89b-12d3-a456-426614174000" },
    });
  });

  it("recusa chave ou titular inválidos", () => {
    expect(pix("cpf", "529.982.247-24")).toEqual(bad("key"));
    expect(pix("cpf", "111.111.111-11")).toEqual(bad("key"));
    expect(pix("phone", "123")).toEqual(bad("key"));
    expect(pix("email", "bia")).toEqual(bad("key"));
    expect(pix("random", "abc")).toEqual(bad("key"));
    expect(pix("cpf", "52998224725", " ")).toEqual(bad("holder"));
  });
});
