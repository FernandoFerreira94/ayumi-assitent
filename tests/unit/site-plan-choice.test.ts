// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  afterLoginTarget,
  decodeSiteChoice,
  encodeSiteChoice,
  parseSiteChoice,
  planSheetHref,
} from "@/features/billing/site-choice";

const q = (s: string) => new URLSearchParams(s);

describe("escolha de plano vinda do site", () => {
  it("lê plano, Agenda automática e período do link do Contratar", () => {
    // Agenda automática está "Em breve" (plans.json autoAgendaAvailable:false): ia=1 não liga nada
    expect(parseSiteChoice(q("criar=1&plano=individual&ia=1&periodo=a"))).toEqual({
      planId: "individual",
      interval: "year",
      autoAgenda: false,
    });
    // Empresa fica fora de venda no lançamento (plans.json sellable:false): o link não guarda escolha
    expect(parseSiteChoice(q("criar=1&plano=empresa_2_3&ia=1&periodo=a"))).toBeNull();
    expect(parseSiteChoice(q("plano=individual&ia=0&periodo=m"))).toEqual({
      planId: "individual",
      interval: "month",
      autoAgenda: false,
    });
  });

  it("sem plano ou com plano desconhecido não guarda nada; ia e período inválidos caem no padrão", () => {
    expect(parseSiteChoice(q("criar=1"))).toBeNull();
    expect(parseSiteChoice(q("plano=premium"))).toBeNull();
    expect(parseSiteChoice(q("plano=individual&ia=x&periodo=z"))).toEqual({
      planId: "individual",
      interval: "month",
      autoAgenda: false,
    });
  });

  it("vai e volta pelo cookie, e cookie adulterado é ignorado", () => {
    const c = { planId: "individual", interval: "year", autoAgenda: false } as const;
    expect(decodeSiteChoice(encodeSiteChoice(c))).toEqual(c);
    expect(decodeSiteChoice(undefined)).toBeNull();
    expect(decodeSiteChoice("admin.a.1")).toBeNull();
    expect(decodeSiteChoice("lixo")).toBeNull();
  });

  it("monta o endereço de Ajustes › Plano com a escolha", () => {
    expect(planSheetHref({ planId: "individual", interval: "year", autoAgenda: true })).toBe(
      "/ajustes/plano?plano=individual&ia=1&periodo=a",
    );
  });

  it("depois do login só desvia quem ia para o Painel, com escolha e cobrança ligada", () => {
    const c = { planId: "individual", interval: "month", autoAgenda: false } as const;
    expect(afterLoginTarget("/agenda", c, true)).toBe("/ajustes/plano?plano=individual&ia=0&periodo=m");
    expect(afterLoginTarget("/agenda", c, false)).toBe("/agenda");
    expect(afterLoginTarget("/agenda", null, true)).toBe("/agenda");
    expect(afterLoginTarget("/admin", c, true)).toBe("/admin");
  });
});
