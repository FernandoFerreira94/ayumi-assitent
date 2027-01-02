import { describe, expect, it } from "vitest";
import { continuesToHours, isProfileComplete, shouldEnterEntry, startEntryAt } from "@/features/onboarding/profile";

const complete = {
  ownerName: "Carla Mendes",
  name: "Studio Carla",
  businessPhone: "+5512987654321",
  segments: ["nail_designer"],
};

describe("isProfileComplete", () => {
  it("sem telefone do salão ainda está completo (o telefone é opcional na entrada)", () => {
    const { businessPhone: _skip, ...semTelefone } = complete;
    expect(isProfileComplete(semTelefone)).toBe(true);
  });

  it("está completo com nome e sobrenome, salão e segmento; telefone e endereço não contam", () => {
    expect(isProfileComplete(complete)).toBe(true);
  });

  it("só o primeiro nome já basta", () => {
    expect(isProfileComplete({ ...complete, ownerName: "Carla" })).toBe(true);
  });

  it("falta quando não tem nome, segmento ou nome do salão", () => {
    expect(isProfileComplete({ ...complete, ownerName: null })).toBe(false);
    expect(isProfileComplete({ ...complete, segments: [] })).toBe(false);
    expect(isProfileComplete({ ...complete, name: "A" })).toBe(false);
  });

  it("conta antiga só com o nome provisório do salão ainda não está completa", () => {
    expect(
      isProfileComplete({
        ownerName: null,
        name: "Estúdio de Carla Mendes",
        segments: [],
      }),
    ).toBe(false);
  });
});

describe("quem entra no fluxo", () => {
  it("conta completa (já fez a entrada e tem os dados) não entra no fluxo", () => {
    expect(shouldEnterEntry(false, true)).toBe(false);
  });

  it("conta nova começa pelo mascote, mesmo com o perfil pronto (profissional convidada)", () => {
    expect(shouldEnterEntry(true, true)).toBe(true);
    expect(startEntryAt({ backFromGoogle: false, newAccount: true })).toBe("assistant");
  });

  it("conta antiga sem os dados entra em Você e não segue para Horários", () => {
    expect(shouldEnterEntry(false, false)).toBe(true);
    expect(startEntryAt({ backFromGoogle: false, newAccount: continuesToHours(false) })).toBe("you");
    expect(continuesToHours(false)).toBe(false);
  });

  it("conta nova incompleta faz o fluxo inteiro, do mascote a Você e Seu salão", () => {
    expect(shouldEnterEntry(true, false)).toBe(true);
    expect(startEntryAt({ backFromGoogle: false, newAccount: continuesToHours(true) })).toBe("assistant");
    expect(continuesToHours(true)).toBe(true);
  });

  it("volta do Google cai na Agenda, mesmo com perfil incompleto", () => {
    expect(startEntryAt({ backFromGoogle: true, newAccount: true })).toBe("calendar");
  });
});

describe("entrada com escolha de idioma", () => {
  it("começa no idioma só para conta nova com a chave", () => {
    expect(startEntryAt({ backFromGoogle: false, newAccount: true, canPickLanguage: true })).toBe("language");
    expect(startEntryAt({ backFromGoogle: false, newAccount: false, canPickLanguage: true })).toBe("you");
    expect(startEntryAt({ backFromGoogle: true, newAccount: true, canPickLanguage: true })).toBe("calendar");
    expect(startEntryAt({ backFromGoogle: false, newAccount: true })).toBe("assistant");
  });
});
