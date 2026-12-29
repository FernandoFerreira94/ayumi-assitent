import { describe, expect, it } from "vitest";
import { hasHesitation, isPlainYes } from "@/features/agenda-ia/yes";

describe("'sim' puro", () => {
  it.each(["sim", "Sim!", "pode confirmar", "isso", "ok", "fechado", "👍", "pode ser", "sim, por favor"])("aceita %s", (t) =>
    expect(isPlainYes(t)).toBe(true),
  );
  it.each(["sim, mas às 16h", "ok, e quanto custa?", "não", "sim?", "", "  ", "pode cancelar", "sim mas não nesse dia"])("recusa %s", (t) =>
    expect(isPlainYes(t)).toBe(false),
  );
});

describe("recuo", () => {
  it.each(["ai mas espera... não cancela ainda, deixa como tava, pfv", "não", "pera", "melhor não", "aii espera deixa eu ver com meu marido", "ñ cancela", "n quero"])(
    "é recuo: %s",
    (t) => expect(hasHesitation(t)).toBe(true),
  );
  it.each(["sim", "pode sim, quarta mesmo", "sim, mas às 16h", "sem problema", "sim, não tem problema"])(
    "não é recuo: %s",
    (t) => expect(hasHesitation(t)).toBe(false),
  );
});
