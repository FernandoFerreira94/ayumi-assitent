import { describe, expect, it } from "vitest";
import { packageBalanceLinkText } from "@/features/payments/package-link";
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
