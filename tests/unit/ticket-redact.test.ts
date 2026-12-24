// @vitest-environment node
import { describe, expect, it } from "vitest";
import { redact } from "@/features/chamados/agente/redact";

describe("redact", () => {
  it.each([
    "+5512992184940",
    "(12) 99218-4940",
    "+55 (12) 99218 - 4940",
    "12.99218.4940",
    "99218-4940",
    "9218 4940",
    "1 2 9 9 2 1 8 4 9 4 0",
    "12    99218    4940",
    "12 99218-49",
    "12\u00a099218\u20134940",
  ])("telefone %s", (phone) => {
    expect(redact(`liga ${phone}, por favor`)).toBe("liga [telefone], por favor");
  });

  it.each(["ana@exemplo.com", "Ana.Maria+agenda@salao-bia.com.br", "joão@exemplo.com"])("e-mail %s", (email) => {
    expect(redact(`meu e-mail é ${email}.`)).toBe("meu e-mail é [e-mail].");
  });

  it.each(["no dia 24/12/2026 às 14:30", "das 9:00 às 18:00", "chamado 1042, 3 vezes", "em 03/11, 1234567 vezes"])(
    "mantém %s",
    (text) => {
      expect(redact(text)).toBe(text);
    },
  );
});
