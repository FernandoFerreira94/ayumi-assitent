import { describe, expect, it } from "vitest";
import { packageBalanceLinkText, packageLinkText } from "@/features/payments/package-link";
import { formatBRL } from "@/lib/dates";

describe("packageBalanceLinkText (link do restante)", () => {
  it("texto exato", () => {
    expect(packageBalanceLinkText({ firstName: "Ana", packageName: "5 Escovas", cents: 10500 }, "https://x/p/t")).toBe(
      `Oi, Ana! Falta ${formatBRL(10500)} do seu pacote de 5 escovas. Pague por Pix ou cartão:\nhttps://x/p/t`,
    );
  });

  it('tira o prefixo "pacote" do nome', () => {
    expect(packageBalanceLinkText({ firstName: "Ana", packageName: "  Pacote Limpeza ", cents: 5000 }, "u")).toContain(
      "do seu pacote de limpeza.",
    );
  });
});

describe("packageLinkText (link do sinal)", () => {
  it("sem restante: texto de sempre", () => {
    expect(packageLinkText({ firstName: "Ana", packageName: "5 Escovas", cents: 22500 }, "u")).toBe(
      `Oi, Ana! Seu pacote de 5 escovas está reservado. Pague ${formatBRL(22500)} por Pix ou cartão para liberar as sessões:\nu`,
    );
  });

  it("com restante: fala em sinal", () => {
    expect(packageLinkText({ firstName: "Ana", packageName: "5 Escovas", cents: 4500, balanceCents: 10500 }, "u")).toBe(
      `Oi, Ana! Seu pacote de 5 escovas está reservado. Pague o sinal de ${formatBRL(4500)} por Pix ou cartão para liberar as sessões:\nu`,
    );
  });
});
