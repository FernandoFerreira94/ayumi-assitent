import { describe, expect, it } from "vitest";
import { congratsText } from "@/features/clients/birthday-text";
import {
  giftBlock,
  giftOffCents,
  giftValidUntil,
  OFFER_DAYS,
  OFFER_PCT,
  parseOffer,
} from "@/features/clients/birthday-gift-rules";

describe("presente de aniversário (regras puras)", () => {
  it("desconto do presente: % sobre o total, arredondado em centavos", () => {
    expect(giftOffCents(9000, 15)).toBe(1350);
    expect(giftOffCents(3333, 15)).toBe(500); // 499,95 -> 500
    expect(giftOffCents(0, 15)).toBe(0);
  });

  it("parabéns com presente acrescenta o desconto e a validade", () => {
    const text = congratsText("Ana", "Estúdio X", { pct: 15, validUntil: "2027-01-04" });
    expect(text).toBe(
      "Feliz aniversário, Ana! 🎉 Toda a equipe do Estúdio X deseja um dia lindo. " +
        "Como presente, você tem 15% de desconto no próximo serviço até 04/01. É só agendar 💜",
    );
    expect(text.endsWith("até 04/01. É só agendar 💜")).toBe(true);
  });

  it("sem presente o parabéns continua igual", () => {
    expect(congratsText("Ana", "Estúdio X")).toBe(
      "Feliz aniversário, Ana! 🎉 Toda a equipe do Estúdio X deseja um dia lindo.",
    );
  });

  it("validade: hoje mais os dias da oferta", () => {
    expect(giftValidUntil("2026-12-05", 30)).toBe("2027-01-04");
  });

  it("oferta: % de 5 a 50 e dias de 7 a 90, inteiros", () => {
    expect(OFFER_PCT).toEqual({ min: 5, max: 50 });
    expect(OFFER_DAYS).toEqual({ min: 7, max: 90 });
    expect(parseOffer("15", "30")).toEqual({ pct: 15, days: 30 });
    expect(parseOffer(" 5 ", "7")).toEqual({ pct: 5, days: 7 });
    expect(parseOffer("50", "90")).toEqual({ pct: 50, days: 90 });
    expect(parseOffer("4", "30")).toBeNull();
    expect(parseOffer("51", "30")).toBeNull();
    expect(parseOffer("15", "6")).toBeNull();
    expect(parseOffer("15", "91")).toBeNull();
    expect(parseOffer("15,5", "30")).toBeNull();
    expect(parseOffer("", "30")).toBeNull();
    expect(parseOffer("abc", "30")).toBeNull();
  });

  describe("giftBlock (quem pode receber o presente hoje)", () => {
    const ana = { birthDay: 10, birthMonth: 1, anonymizedAt: null };
    it("faz aniversário hoje: pode", () => {
      expect(giftBlock(ana, "2031-01-10")).toBeNull();
    });
    it("não é hoje: bloqueia", () => {
      expect(giftBlock(ana, "2031-01-11")).toBe("NOT_BIRTHDAY");
    });
    it("sem aniversário cadastrado: bloqueia", () => {
      expect(giftBlock({ birthDay: null, birthMonth: null, anonymizedAt: null }, "2031-01-10")).toBe("NOT_BIRTHDAY");
    });
    it("anonimizada ou inexistente: não encontrada", () => {
      expect(giftBlock({ ...ana, anonymizedAt: new Date() }, "2031-01-10")).toBe("NOT_FOUND");
      expect(giftBlock(undefined, "2031-01-10")).toBe("NOT_FOUND");
    });
    it("29/02 comemora em 28/02 nos anos não bissextos", () => {
      const leap = { birthDay: 29, birthMonth: 2, anonymizedAt: null };
      expect(giftBlock(leap, "2031-02-28")).toBeNull();
      expect(giftBlock(leap, "2031-03-01")).toBe("NOT_BIRTHDAY");
      expect(giftBlock(leap, "2032-02-29")).toBeNull();
      expect(giftBlock(leap, "2032-02-28")).toBe("NOT_BIRTHDAY");
    });
  });
});
