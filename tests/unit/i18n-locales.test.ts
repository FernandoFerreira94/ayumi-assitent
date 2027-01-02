import { describe, expect, it } from "vitest";
import { isLocale, langGate, localeFromTimeZone, matchLocale, suggestLocale } from "@/i18n/locales";

describe("idiomas", () => {
  it("reconhece o idioma pelas etiquetas do aparelho", () => {
    expect(matchLocale(["de-DE", "es-419", "en"])).toBe("es");
    expect(matchLocale(["pt-PT"])).toBe("pt-BR");
    expect(matchLocale(["EN-us"])).toBe("en");
    expect(matchLocale(["de", "fr"])).toBeNull();
    expect(matchLocale([])).toBeNull();
  });

  it("usa o país, pelo fuso, só como segundo recurso", () => {
    expect(localeFromTimeZone("America/Sao_Paulo")).toBe("pt-BR");
    expect(localeFromTimeZone("America/Manaus")).toBe("pt-BR");
    expect(localeFromTimeZone("America/Argentina/Buenos_Aires")).toBe("es");
    expect(localeFromTimeZone("Europe/Madrid")).toBe("es");
    expect(localeFromTimeZone("Europe/Berlin")).toBe("en");
    expect(localeFromTimeZone("")).toBe("en");
  });

  it("o idioma do aparelho vence o país", () => {
    expect(suggestLocale(["es-AR"], "America/Sao_Paulo")).toBe("es");
    expect(suggestLocale(["de"], "America/Sao_Paulo")).toBe("pt-BR");
  });

  it("recusa valor inválido", () => {
    expect(isLocale("xx")).toBe(false);
    expect(isLocale(undefined)).toBe(false);
    expect(isLocale("es")).toBe(true);
  });

  it("o script do head só troca o lang com cookie válido", () => {
    const run = (cookie: string) => {
      const documentElement = { lang: "pt-BR" };
      new Function("document", langGate)({ cookie, documentElement });
      return documentElement.lang;
    };
    expect(run("a=1; bubbly_lang=es")).toBe("es");
    expect(run("bubbly_lang=xx")).toBe("pt-BR");
    expect(run("xbubbly_lang=en")).toBe("pt-BR");
  });
});
